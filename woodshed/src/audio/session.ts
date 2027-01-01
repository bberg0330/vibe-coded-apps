/** Not in TypeScript's own types yet. Safari has it from version 16.4. */
type NavigatorWithAudioSession = Navigator & { audioSession?: { type: 'auto' | 'playback' } }

/**
 * Plays even while an iPhone or iPad is set to silent, as a music app does,
 * until the returned function is called. Don't keep it on with the microphone,
 * which this kind of session shuts out.
 */
export function playWhenSilenced(): () => void {
  const { audioSession } = navigator as NavigatorWithAudioSession
  if (!audioSession) return () => {}
  audioSession.type = 'playback'
  return () => {
    audioSession.type = 'auto'
  }
}
