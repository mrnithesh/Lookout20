import React from 'react'
import ReactDOM from 'react-dom/client'
import { PetApp } from './PetApp'
import '@renderer/shared/theme.css'
import './pet.css'
import '@renderer/shared/avatars.css'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <PetApp />
  </React.StrictMode>
)
