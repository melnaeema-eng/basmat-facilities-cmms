
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import {isSupabaseConfigured} from './lib/supabaseClient'
import ConfigurationRequired from './components/ConfigurationRequired'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>{isSupabaseConfigured?<App />:<ConfigurationRequired/>}</React.StrictMode>,
)


// A successful entry load removes the one-shot cache-busting marker without navigation.
const startupUrl=new URL(window.location.href)
if(startupUrl.searchParams.has('__bafm_reload')){
 startupUrl.searchParams.delete('__bafm_reload')
 window.history.replaceState(window.history.state,'',startupUrl.pathname+startupUrl.search+startupUrl.hash)
}
