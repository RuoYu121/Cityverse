import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import {useCity} from './store';
import './style.css';

const mapParam = new URLSearchParams(window.location.search).get('map');
useCity.getState().setMap(mapParam === 'organic' ? 'organic' : 'zhujiang');

createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
