import { useEffect, useRef, useState } from 'react'
import { audioContext } from '../audio/context'
import { MicrophoneError, openMicrophone, type Microphone, type MicrophoneProblem } from '../input/microphone'

/**
 * The microphone, off until `turnOn` is called from a tap. `turnOff` or the
 * component that uses it going away turns it off again.
 */
export function useMicrophone() {
  const [microphone, setMicrophone] = useState<Microphone | null>(null)
  const [problem, setProblem] = useState<MicrophoneProblem | null>(null)
  const opening = useRef<Promise<void> | null>(null)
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

  /** Resolves once the microphone is on, or `problem` says why not. */
  function turnOn(): Promise<void> {
    // A second tap while the browser is still asking waits for the same answer.
    opening.current ??= open()
    return opening.current
  }

  async function open() {
    try {
      const opened = await openMicrophone(audioContext())
      // The learner went back while the browser was asking.
      if (isGone.current) return opened.close()
      setProblem(null)
      setMicrophone(opened)
    } catch (error) {
      setProblem(error instanceof MicrophoneError ? error.problem : 'unsupported')
    } finally {
      opening.current = null
    }
  }

  return { microphone, problem, turnOn, turnOff: () => setMicrophone(null) }
}
