import { GoogleGenAI, LiveServerMessage, Modality, FunctionDeclaration, Type, LiveSession } from "@google/genai";
import { MODEL_NAME, SAMPLE_RATE_INPUT, SAMPLE_RATE_OUTPUT, SYSTEM_INSTRUCTION } from "../constants";
import { createPcmBlob, decode, decodeAudioData } from "./audioUtils";

// Define tools
const tools: FunctionDeclaration[] = [
  {
    name: 'setTheme',
    description: 'Changes the application theme/color mode.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        theme: {
          type: Type.STRING,
          description: 'The theme to apply. Can be "light" or "dark".',
          enum: ['light', 'dark']
        }
      },
      required: ['theme']
    }
  },
  {
    name: 'createNote',
    description: 'Creates a new text note in the application.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        content: {
          type: Type.STRING,
          description: 'The content of the note.'
        }
      },
      required: ['content']
    }
  },
  {
    name: 'searchWeb',
    description: 'Opens a google search for a given query.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'The search query.'
        }
      },
      required: ['query']
    }
  }
];

interface Callbacks {
  onOpen: () => void;
  onMessage: (text: string | null, isUser: boolean, toolCall?: any) => void;
  onError: (error: Error) => void;
  onClose: () => void;
}

export class GeminiLiveService {
  private ai: GoogleGenAI;
  private sessionPromise: Promise<LiveSession> | null = null;
  private inputAudioContext: AudioContext | null = null;
  private outputAudioContext: AudioContext | null = null;
  private inputSource: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private outputNode: GainNode | null = null;
  private nextStartTime = 0;
  private sources = new Set<AudioBufferSourceNode>();
  private currentInputTranscription = '';
  private currentOutputTranscription = '';

  // Expose analysers for visualization
  public inputAnalyser: AnalyserNode | null = null;
  public outputAnalyser: AnalyserNode | null = null;

  constructor() {
    this.ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  }

  public async connect(callbacks: Callbacks, executeTool: (name: string, args: any) => Promise<any>) {
    // Initialize Audio Contexts
    this.inputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({
      sampleRate: SAMPLE_RATE_INPUT,
    });
    this.outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({
      sampleRate: SAMPLE_RATE_OUTPUT,
    });

    // Setup visualizer nodes
    this.inputAnalyser = this.inputAudioContext.createAnalyser();
    this.inputAnalyser.fftSize = 256;
    this.outputAnalyser = this.outputAudioContext.createAnalyser();
    this.outputAnalyser.fftSize = 256;

    this.outputNode = this.outputAudioContext.createGain();
    this.outputNode.connect(this.outputAnalyser);
    this.outputAnalyser.connect(this.outputAudioContext.destination);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      this.sessionPromise = this.ai.live.connect({
        model: MODEL_NAME,
        callbacks: {
          onopen: () => {
            callbacks.onOpen();
            this.startInputStreaming(stream);
          },
          onmessage: async (message: LiveServerMessage) => {
            await this.handleMessage(message, callbacks, executeTool);
          },
          onerror: (e) => {
            console.error("Gemini Live Error:", e);
            callbacks.onError(new Error("Connection error occurred."));
          },
          onclose: () => {
            callbacks.onClose();
          }
        },
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: SYSTEM_INSTRUCTION,
          inputAudioTranscription: { model: MODEL_NAME }, // Enable user transcription
          outputAudioTranscription: { model: MODEL_NAME }, // Enable model transcription (optional, helpful for UI)
          tools: [{ functionDeclarations: tools }]
        }
      });
    } catch (err) {
      callbacks.onError(err as Error);
    }
  }

  private startInputStreaming(stream: MediaStream) {
    if (!this.inputAudioContext || !this.sessionPromise) return;

    this.inputSource = this.inputAudioContext.createMediaStreamSource(stream);
    this.inputSource.connect(this.inputAnalyser!);
    
    // Using ScriptProcessor for raw PCM access (standard for Gemini Live examples)
    this.processor = this.inputAudioContext.createScriptProcessor(4096, 1, 1);
    
    this.processor.onaudioprocess = (e) => {
      const inputData = e.inputBuffer.getChannelData(0);
      const pcmBlob = createPcmBlob(inputData);
      
      this.sessionPromise!.then((session) => {
        session.sendRealtimeInput({ media: pcmBlob });
      });
    };

    this.inputSource.connect(this.processor);
    this.processor.connect(this.inputAudioContext.destination);
  }

  private async handleMessage(
    message: LiveServerMessage, 
    callbacks: Callbacks, 
    executeTool: (name: string, args: any) => Promise<any>
  ) {
    // 1. Handle Audio Output
    const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
    if (base64Audio && this.outputAudioContext && this.outputNode) {
      this.nextStartTime = Math.max(this.nextStartTime, this.outputAudioContext.currentTime);
      
      const audioBuffer = await decodeAudioData(
        decode(base64Audio),
        this.outputAudioContext,
        SAMPLE_RATE_OUTPUT,
        1
      );

      const source = this.outputAudioContext.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(this.outputNode);
      source.addEventListener('ended', () => {
        this.sources.delete(source);
      });
      
      source.start(this.nextStartTime);
      this.nextStartTime += audioBuffer.duration;
      this.sources.add(source);
    }

    // 2. Handle Transcriptions
    if (message.serverContent?.inputTranscription) {
      this.currentInputTranscription += message.serverContent.inputTranscription.text;
    }
    if (message.serverContent?.outputTranscription) {
      this.currentOutputTranscription += message.serverContent.outputTranscription.text;
    }

    if (message.serverContent?.turnComplete) {
      if (this.currentInputTranscription.trim()) {
        callbacks.onMessage(this.currentInputTranscription, true);
      }
      if (this.currentOutputTranscription.trim()) {
        callbacks.onMessage(this.currentOutputTranscription, false);
      }
      this.currentInputTranscription = '';
      this.currentOutputTranscription = '';
    }

    // 3. Handle Interruption
    if (message.serverContent?.interrupted) {
      this.sources.forEach(source => source.stop());
      this.sources.clear();
      this.nextStartTime = 0;
      this.currentInputTranscription = '';
      this.currentOutputTranscription = '';
    }

    // 4. Handle Tool Calls
    if (message.toolCall) {
      for (const fc of message.toolCall.functionCalls) {
        callbacks.onMessage(null, false, fc); // Notify UI of tool usage
        
        try {
          const result = await executeTool(fc.name, fc.args);
          
          this.sessionPromise!.then((session) => {
            session.sendToolResponse({
              functionResponses: {
                id: fc.id,
                name: fc.name,
                response: { result: result || "Success" }
              }
            });
          });
        } catch (error) {
           this.sessionPromise!.then((session) => {
            session.sendToolResponse({
              functionResponses: {
                id: fc.id,
                name: fc.name,
                response: { error: (error as Error).message }
              }
            });
          });
        }
      }
    }
  }

  public async disconnect() {
    if (this.sessionPromise) {
        // There is no explicit close() on LiveSession in the current types, 
        // usually we just stop sending and close contexts, or relies on server timeout/close.
        // However, we can close the contexts.
        this.inputSource?.disconnect();
        this.processor?.disconnect();
        this.inputAudioContext?.close();
        this.outputAudioContext?.close();
        this.sources.forEach(s => s.stop());
        this.sources.clear();
        this.sessionPromise = null;
    }
  }
}
