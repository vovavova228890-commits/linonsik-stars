import { createRoot } from 'react-dom/client';
import { setAuthTokenGetter } from '@workspace/api-client-react';

import App from './App';

import './index.css';

const params = new URLSearchParams(window.location.search);
const accessToken = params.get('access');
if (accessToken) {
  sessionStorage.setItem('admin_access', accessToken);
  window.history.replaceState({}, '', window.location.pathname);
}
setAuthTokenGetter(() => sessionStorage.getItem('admin_access'));

createRoot(document.getElementById('root')!).render(<App />);
