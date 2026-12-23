// src/services/sttService.js - Robust Speech-to-Text & Voice Dictation Service
// 100% Expo Go compatible - zero unbundled native module dependencies
import * as FileSystem from 'expo-file-system';
import Storage from './storage';

class STTService {
  constructor() {
    this.isRecording = false;
  }

  hasNativeRecording() {
    return false; // Expo Go uses soft-keyboard native dictation (Google/Siri Voice Typing)
  }

  async requestPermission() {
    return true;
  }

  async startRecording() {
    return {
      success: false,
      useKeyboardDictation: true,
      message: 'Klavyenizdeki mikrofon tuşuna basarak İngilizce konuşabilirsiniz.'
    };
  }

  async stopRecording() {
    this.isRecording = false;
    return {
      success: false,
      error: 'NO_RECORDING'
    };
  }

  async transcribeAudio(audioUri) {
    if (!audioUri) return { success: false };
    return { success: false, error: 'NOT_SUPPORTED' };
  }
}

export const sttService = new STTService();
export default sttService;
