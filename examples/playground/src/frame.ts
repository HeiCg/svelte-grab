import { mount } from 'svelte';
import FrameApp from './components/fixtures/FrameApp.svelte';

// A second Svelte dev app, loaded in a same-origin iframe by App.svelte. It has
// no svelte-grab of its own: the parent page's tools reach into it.
mount(FrameApp, { target: document.getElementById('frame-app')! });
