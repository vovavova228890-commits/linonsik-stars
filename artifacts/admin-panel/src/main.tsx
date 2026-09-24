import { createRoot } from 'react-dom/client';
import { setAuthTokenGetter } from '@workspace/api-client-react';

import App from './App';

import './index.css';

const params = new URLSearchParams(window.location.search);
const botInstance = params.get('bot');
if (botInstance === 'primary' || botInstance === 'second') {
  sessionStorage.setItem('admin_bot_instance', botInstance);
} else if (!sessionStorage.getItem('admin_bot_instance')) {
  sessionStorage.setItem('admin_bot_instance', 'second');
}
const accessToken = params.get('access');
if (accessToken) {
  sessionStorage.setItem('admin_access', accessToken);
  params.delete('access');
  const query = params.toString();
  window.history.replaceState(
    {},
    '',
    `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`,
  );
}
setAuthTokenGetter(() => sessionStorage.getItem('admin_access'));

createRoot(document.getElementById('root')!).render(<App />);
