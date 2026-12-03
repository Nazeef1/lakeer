export interface Lang {
  code: string;      // our id
  label: string;     // shown in the UI
  native: string;
  tts: string;       // BCP-47 for speechSynthesis
  instruction: string; // what the model is told
}

export const LANGS: Lang[] = [
  { code: "en", label: "English", native: "English", tts: "en-IN", instruction: "Simple Indian English, short sentences, Class 10 vocabulary." },
  { code: "hinglish", label: "Hinglish", native: "Hinglish", tts: "hi-IN", instruction: "Hinglish: Hindi written in Roman script mixed with English maths words, the way Indian students actually text (e.g. 'Dekho line 3 pe kya hua minus sign ke saath?'). Keep maths terms in English." },
  { code: "hi", label: "Hindi", native: "हिन्दी", tts: "hi-IN", instruction: "Hindi in Devanagari. Keep maths symbols and variable names as is; common terms like 'equation', 'term' may stay in English if a student would say them that way." },
  { code: "mr", label: "Marathi", native: "मराठी", tts: "mr-IN", instruction: "Marathi in Devanagari, friendly tone, maths symbols unchanged." },
  { code: "bn", label: "Bengali", native: "বাংলা", tts: "bn-IN", instruction: "Bengali script, friendly tone, maths symbols unchanged." },
  { code: "ta", label: "Tamil", native: "தமிழ்", tts: "ta-IN", instruction: "Tamil script, friendly tone, maths symbols unchanged." },
  { code: "te", label: "Telugu", native: "తెలుగు", tts: "te-IN", instruction: "Telugu script, friendly tone, maths symbols unchanged." },
  { code: "kn", label: "Kannada", native: "ಕನ್ನಡ", tts: "kn-IN", instruction: "Kannada script, friendly tone, maths symbols unchanged." },
  { code: "gu", label: "Gujarati", native: "ગુજરાતી", tts: "gu-IN", instruction: "Gujarati script, friendly tone, maths symbols unchanged." },
];

export const langOf = (code: string) => LANGS.find((l) => l.code === code) ?? LANGS[0];
