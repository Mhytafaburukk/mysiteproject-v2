// expo-audio already supports browsers; this picks a recording format phones can play
// and lets the player open files from the virtual file system.
import * as ExpoAudio from 'expo-audio';
import { toPlayableUrl } from './fileSystem';

export * from 'expo-audio';

const CANDIDATES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus'];

function pickMimeType() {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type));
}

// A message (audio encrypted, base64 twice) must fit a 1 MiB Firestore document, so 60 s
// has to stay well below 590 KB. The library default of 128 kbps would not fit.
const web = { mimeType: pickMimeType(), bitsPerSecond: 32000 };

export const RecordingPresets = {
  HIGH_QUALITY: { ...ExpoAudio.RecordingPresets.HIGH_QUALITY, web },
  LOW_QUALITY: { ...ExpoAudio.RecordingPresets.LOW_QUALITY, web },
};

export function createAudioPlayer(source, options) {
  const resolved = source?.uri ? { ...source, uri: toPlayableUrl(source.uri) } : source;
  return ExpoAudio.createAudioPlayer(resolved, options);
}

// Screens call stop() while unmounting even when nothing was recorded; native ignores that.
export function useAudioRecorder(options, statusListener) {
  const recorder = ExpoAudio.useAudioRecorder(options, statusListener);
  if (!recorder.linguaSafeStop) {
    const stop = recorder.stop.bind(recorder);
    recorder.stop = async () => {
      if (recorder.isRecording) await stop();
    };
    recorder.linguaSafeStop = true;
  }
  return recorder;
}
