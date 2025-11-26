import React from 'react';
import { Note } from '../types';

interface NotesPanelProps {
  notes: Note[];
  onDelete: (id: string) => void;
}

const NotesPanel: React.FC<NotesPanelProps> = ({ notes, onDelete }) => {
  if (notes.length === 0) {
    return (
      <div className="text-gray-500 text-sm text-center italic mt-10">
        No notes yet. Ask Braina to "create a note".
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {notes.map((note) => (
        <div key={note.id} className="bg-slate-800/50 p-4 rounded-lg border border-slate-700 shadow-sm transition hover:bg-slate-800">
          <p className="text-slate-200 text-sm whitespace-pre-wrap">{note.content}</p>
          <div className="flex justify-between items-center mt-3">
            <span className="text-xs text-slate-500">
              {note.createdAt.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
            </span>
            <button 
              onClick={() => onDelete(note.id)}
              className="text-xs text-red-400 hover:text-red-300 transition"
            >
              Delete
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};

export default NotesPanel;
