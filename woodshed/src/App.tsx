import { useState } from 'react'
import { cards } from './engine/cards'
import { PORTRAIT_PHONE, useMediaQuery } from './hooks/useMediaQuery'
import { wakeSound } from './hooks/usePiano'
import { DrillScreen } from './screens/DrillScreen'
import { HomeScreen } from './screens/HomeScreen'
import { PianoScreen } from './screens/PianoScreen'
import { TunerScreen } from './screens/TunerScreen'
import { TurnPhoneScreen } from './screens/TurnPhoneScreen'

type Screen = 'home' | 'tuner' | 'piano' | 'drill'

/** What to practice until there are lessons that teach notes: three on the thinnest string, as they are written. */
const FIRST_NOTES = cards('treble', 'E5 F5 G5')

export default function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [isAskingToTurn, setIsAskingToTurn] = useState(false)
  const [staysInPortrait, setStaysInPortrait] = useState(false)
  const isPortraitPhone = useMediaQuery(PORTRAIT_PHONE)

  // Asked only before practice starts: turning the phone back later keeps the screen open.
  if (isAskingToTurn && !isPortraitPhone) setIsAskingToTurn(false)

  function practice(on: Exclude<Screen, 'home'>) {
    setIsAskingToTurn(isPortraitPhone && !staysInPortrait)
    setScreen(on)
  }

  if (isAskingToTurn) {
    return (
      <TurnPhoneScreen
        onStay={() => {
          setStaysInPortrait(true)
          setIsAskingToTurn(false)
        }}
      />
    )
  }
  const goHome = () => setScreen('home')
  switch (screen) {
    case 'home':
      return (
        <HomeScreen
          deck={FIRST_NOTES}
          onPractice={() => practice('drill')}
          onPlayPiano={() => {
            wakeSound()
            practice('piano')
          }}
          onTune={() => practice('tuner')}
        />
      )
    case 'tuner':
      return <TunerScreen onDone={goHome} />
    case 'piano':
      return <PianoScreen onBack={goHome} />
    case 'drill':
      return <DrillScreen deck={FIRST_NOTES} onDone={goHome} />
  }
}
