import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/lib/theme'
import '@/lib/install'
import { startSwaying } from '@/lib/motion'
import App from './App'
import './index.css'

startSwaying()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
