import { useEffect, useRef, useState } from 'react'
import { audioContext } from '../audio/context'
import { MicrophoneError, openMicrophone, type Microphone, type MicrophoneProblem } from '../input/microphone'

/**
 * The microphone, off until `turnOn` is called from a tap. It turns off when
 * the component that uses it goes away.
 */
export function useMicrophone() {
  const [microphone, setMicrophone] = useState<Microphone | null>(null)
  const [problem, setProblem] = useState<MicrophoneProblem | null>(null)
  const isOpening = useRef(false)
  const isGone = useRef(false)

  useEffect(() => {
    isGone.current = false
    return () => void (isGone.current = true)
  }, [])

  useEffect(() => {
    if (!microphone) return
    const stopWaiting = microphone.onLost(() => {
      setMicrophone(null)
      setProblem('missing')
    })
    return () => {
      stopWaiting()
      microphone.close()
    }
  }, [microphone])

  async function turnOn() {
    // A second tap while the browser is still asking.
    if (isOpening.current) return
    isOpening.current = true
    try {
      const opened = await openMicrophone(audioContext())
      // The learner went back while the browser was asking.
      if (isGone.current) return opened.close()
      setProblem(null)
      setMicrophone(opened)
    } catch (error) {
      setProblem(error instanceof MicrophoneError ? error.problem : 'unsupported')
    } finally {
      isOpening.current = false
    }
  }

  return { microphone, problem, turnOn }
}
