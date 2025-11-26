import React, { useState, useRef, useEffect, useCallback } from 'react';
import { GeminiLiveService } from './services/geminiLive';
import AudioVisualizer from './components/AudioVisualizer';
import NotesPanel from './components/NotesPanel';
import { ConnectionState, Message, Note } from './types';
import { Mic, MicOff, Power, List, MessageSquare, Terminal, Activity, X } from 'lucide-react';

const App: React.FC = () => {
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.DISCONNECTED);
  const [messages, setMessages] = useState<Message[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [activeTab, setActiveTab] = useState<'chat' | 'notes'>('chat');
  
  const liveServiceRef = useRef<GeminiLiveService | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Initialize service ref
  if (!liveServiceRef.current) {
    liveServiceRef.current = new GeminiLiveService();
  }

  // Auto-scroll chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Handle Tool Execution
  const handleToolExecution = useCallback(async (name: string, args: any) => {
    switch (name) {
      case 'setTheme':
        setTheme(args.theme);
        return `Theme set to ${args.theme}`;
      
      case 'createNote':
        const newNote: Note = {
          id: crypto.randomUUID(),
          content: args.content,
          createdAt: new Date()
        };
        setNotes(prev => [newNote, ...prev]);
        setActiveTab('notes'); // Switch view to show the new note
        return "Note created successfully.";
      
      case 'searchWeb':
        window.open(`https://www.google.com/search?q=${encodeURIComponent(args.query)}`, '_blank');
        return `Opened Google Search for ${args.query}`;
      
      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  }, []);

  const toggleConnection = async () => {
    if (connectionState === ConnectionState.CONNECTED || connectionState === ConnectionState.CONNECTING) {
      await liveServiceRef.current?.disconnect();
      setConnectionState(ConnectionState.DISCONNECTED);
    } else {
      setConnectionState(ConnectionState.CONNECTING);
      await liveServiceRef.current?.connect(
        {
          onOpen: () => setConnectionState(ConnectionState.CONNECTED),
          onClose: () => setConnectionState(ConnectionState.DISCONNECTED),
          onError: (err) => {
            console.error(err);
            setConnectionState(ConnectionState.ERROR);
            setTimeout(() => setConnectionState(ConnectionState.DISCONNECTED), 3000);
          },
          onMessage: (text, isUser, toolCall) => {
            if (text) {
              setMessages(prev => [...prev, {
                id: crypto.randomUUID(),
                role: isUser ? 'user' : 'model',
                text: text,
                timestamp: new Date()
              }]);
            }
            if (toolCall) {
               setMessages(prev => [...prev, {
                id: crypto.randomUUID(),
                role: 'system',
                text: `Executing: ${toolCall.name}...`,
                timestamp: new Date()
              }]);
            }
          }
        },
        handleToolExecution
      );
    }
  };

  const handleDeleteNote = (id: string) => {
    setNotes(prev => prev.filter(n => n.id !== id));
  };

  // Theme Classes
  const bgClass = theme === 'dark' ? 'bg-slate-900' : 'bg-gray-50';
  const textClass = theme === 'dark' ? 'text-slate-100' : 'text-gray-900';
  const panelClass = theme === 'dark' ? 'bg-slate-800/80 border-slate-700' : 'bg-white border-gray-200';
  const accentClass = 'text-blue-500';

  return (
    <div className={`flex flex-col h-screen w-full transition-colors duration-500 ${bgClass} ${textClass}`}>
      
      {/* Header */}
      <header className={`flex items-center justify-between px-6 py-4 border-b ${theme === 'dark' ? 'border-slate-800' : 'border-gray-200'} backdrop-blur-md sticky top-0 z-10`}>
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-blue-500 to-cyan-400 flex items-center justify-center shadow-lg shadow-blue-500/20">
            <Activity className="w-5 h-5 text-white" />
          </div>
          <h1 className="text-xl font-bold tracking-tight">Braina <span className="font-light opacity-70">Web</span></h1>
        </div>
        
        <div className="flex items-center gap-2">
          <span className={`text-xs px-2 py-1 rounded-full border ${
            connectionState === ConnectionState.CONNECTED ? 'border-green-500/30 bg-green-500/10 text-green-500' :
            connectionState === ConnectionState.CONNECTING ? 'border-yellow-500/30 bg-yellow-500/10 text-yellow-500' :
            'border-slate-500/30 bg-slate-500/10 text-slate-500'
          }`}>
            {connectionState}
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex overflow-hidden max-w-7xl w-full mx-auto p-4 md:p-6 gap-6">
        
        {/* Left Col: Conversation & Status */}
        <section className="flex-1 flex flex-col min-w-0 gap-6">
          
          {/* Visualizer & Assistant Status */}
          <div className={`relative h-48 md:h-64 rounded-2xl border ${panelClass} flex flex-col items-center justify-center overflow-hidden shadow-xl transition-all duration-300`}>
            <div className="absolute inset-0 z-0 opacity-20 bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')]"></div>
            
            {/* Orb Effect */}
            <div className={`absolute w-32 h-32 rounded-full blur-3xl transition-opacity duration-700 ${
              connectionState === ConnectionState.CONNECTED ? 'bg-blue-500/40 opacity-100' : 'bg-slate-500/10 opacity-20'
            }`} />

            <div className="z-10 w-full px-12 h-24 flex items-center justify-center">
              <AudioVisualizer 
                analyser={liveServiceRef.current?.outputAnalyser || null} 
                isActive={connectionState === ConnectionState.CONNECTED}
                barColor={theme === 'dark' ? '#60a5fa' : '#3b82f6'}
              />
            </div>
            
            <p className="z-10 mt-4 text-sm font-medium opacity-60 animate-pulse">
              {connectionState === ConnectionState.CONNECTED ? "Listening..." : "Ready to connect"}
            </p>
          </div>

          {/* Chat / Content Area */}
          <div className={`flex-1 rounded-2xl border ${panelClass} shadow-sm overflow-hidden flex flex-col`}>
             {/* Tabs */}
             <div className={`flex border-b ${theme === 'dark' ? 'border-slate-700' : 'border-gray-200'}`}>
                <button 
                  onClick={() => setActiveTab('chat')}
                  className={`flex-1 py-3 text-sm font-medium flex items-center justify-center gap-2 transition-colors ${activeTab === 'chat' ? accentClass + ' border-b-2 border-blue-500' : 'opacity-60 hover:opacity-100'}`}
                >
                  <MessageSquare className="w-4 h-4" /> Chat History
                </button>
                <button 
                  onClick={() => setActiveTab('notes')}
                  className={`flex-1 py-3 text-sm font-medium flex items-center justify-center gap-2 transition-colors ${activeTab === 'notes' ? accentClass + ' border-b-2 border-blue-500' : 'opacity-60 hover:opacity-100'}`}
                >
                  <List className="w-4 h-4" /> Notes ({notes.length})
                </button>
             </div>

             {/* Tab Content */}
             <div className="flex-1 overflow-y-auto p-4 scrollbar-hide relative">
                {activeTab === 'chat' ? (
                  <div className="space-y-4">
                    {messages.length === 0 && (
                      <div className="flex flex-col items-center justify-center h-full opacity-40 gap-4 mt-12">
                        <Terminal className="w-12 h-12" />
                        <p className="text-sm">Start a conversation to see transcriptions.</p>
                      </div>
                    )}
                    {messages.map((msg) => (
                      <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm shadow-sm ${
                          msg.role === 'user' 
                            ? 'bg-blue-600 text-white rounded-br-none' 
                            : msg.role === 'system'
                              ? 'bg-transparent border border-blue-500/30 text-blue-400 italic text-xs py-1'
                              : `${theme === 'dark' ? 'bg-slate-700' : 'bg-gray-100'} rounded-bl-none`
                        }`}>
                          {msg.text}
                        </div>
                      </div>
                    ))}
                    <div ref={messagesEndRef} />
                  </div>
                ) : (
                  <NotesPanel notes={notes} onDelete={handleDeleteNote} />
                )}
             </div>
          </div>

        </section>

      </main>

      {/* Footer Controls */}
      <footer className={`p-6 flex justify-center sticky bottom-0 z-20`}>
         <div className={`flex items-center gap-6 px-8 py-4 rounded-full border shadow-2xl backdrop-blur-xl ${theme === 'dark' ? 'bg-slate-800/90 border-slate-700' : 'bg-white/90 border-gray-200'}`}>
            
            <button 
              onClick={toggleConnection}
              disabled={connectionState === ConnectionState.CONNECTING}
              className={`w-14 h-14 rounded-full flex items-center justify-center transition-all duration-300 transform hover:scale-105 shadow-lg ${
                connectionState === ConnectionState.CONNECTED 
                  ? 'bg-red-500 hover:bg-red-600 shadow-red-500/30' 
                  : connectionState === ConnectionState.CONNECTING
                    ? 'bg-yellow-500 cursor-wait'
                    : 'bg-blue-600 hover:bg-blue-500 shadow-blue-500/30'
              }`}
            >
              {connectionState === ConnectionState.CONNECTED ? <MicOff className="text-white w-6 h-6" /> : <Mic className="text-white w-6 h-6" />}
            </button>
            
            <div className="flex flex-col text-left">
              <span className="text-xs font-bold uppercase tracking-wider opacity-50">Main Control</span>
              <span className="text-sm font-medium">
                {connectionState === ConnectionState.CONNECTED ? 'Tap to Disconnect' : 'Tap to Start Braina'}
              </span>
            </div>

         </div>
      </footer>

    </div>
  );
};

export default App;
