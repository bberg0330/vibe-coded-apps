import { useState } from 'react'
import { PORTRAIT_PHONE, useMediaQuery } from './hooks/useMediaQuery'
import { HomeScreen } from './screens/HomeScreen'
import { TunerScreen } from './screens/TunerScreen'
import { TurnPhoneScreen } from './screens/TurnPhoneScreen'

export default function App() {
  const [screen, setScreen] = useState<'home' | 'turn phone' | 'tuner'>('home')
  const [staysInPortrait, setStaysInPortrait] = useState(false)
  const isPortraitPhone = useMediaQuery(PORTRAIT_PHONE)

  // Asked only before practice starts: turning the phone back later keeps the tuner open.
  if (screen === 'turn phone' && !isPortraitPhone) setScreen('tuner')

  switch (screen) {
    case 'home':
      return (
        <HomeScreen onTune={() => setScreen(isPortraitPhone && !staysInPortrait ? 'turn phone' : 'tuner')} />
      )
    case 'turn phone':
      return (
        <TurnPhoneScreen
          onStay={() => {
            setStaysInPortrait(true)
            setScreen('tuner')
          }}
        />
      )
    case 'tuner':
      return <TunerScreen onDone={() => setScreen('home')} />
  }
}
