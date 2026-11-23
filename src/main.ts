import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import './design/tokens.css'
import { router } from './router'
import { applyTheme, useUi } from './stores/ui'

const app = createApp(App)
app.use(createPinia()).use(router)
applyTheme(useUi().theme)
app.mount('#app')
