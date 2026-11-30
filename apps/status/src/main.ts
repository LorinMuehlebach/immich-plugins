import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { listenForInstallPrompt } from './lib/install.svelte.ts';

listenForInstallPrompt();
mount(App, { target: document.getElementById('app')! });
