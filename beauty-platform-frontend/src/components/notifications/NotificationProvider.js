import toast, { Toaster } from "react-hot-toast";
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import API from '../../services/api';
import useOperationsStatus from '../../hooks/useOperationsStatus';
import useSession from '../../auth/hooks/useSession';
import { tokenStorage } from '../../utils/authStorage';

function NotificationProvider(){
const { productStoreEnabled } = useOperationsStatus();
const { token } = useSession('customer');
const { pathname } = useLocation();
const adminPage = pathname.startsWith('/admin');
useEffect(() => {
  if (!token || adminPage) return;
  let cancelled = false;
  let running = false;
  const check = async () => {
    if (running || document.visibilityState === 'hidden') return;
    running = true;
    try {
      const { data } = await API.get('/availability/notifications', { authRole: 'customer', skipAuthRedirect: true });
      if (cancelled || tokenStorage.getAccess('customer') !== token) return;
      for (const notification of data.notifications || []) {
        if (!productStoreEnabled && notification.type === 'product') continue;
        if (cancelled || tokenStorage.getAccess('customer') !== token) return;
        toast.success(`${notification.name} is available again. Visit ${notification.type === 'product' ? 'Products' : 'Services'} to ${notification.type === 'product' ? 'order' : 'book'}.`, { id: `availability-${notification.id}`, duration: 10000 });
        await API.post('/availability/acknowledge', { id: notification.id }, { authRole: 'customer', skipAuthRedirect: true });
      }
    } catch { /* Keep saved requests for the next successful check. */ }
    finally { running = false; }
  };
  check();
  const interval = setInterval(check, 60000);
  window.addEventListener('focus', check);
  return () => { cancelled = true; clearInterval(interval); window.removeEventListener('focus', check); };
}, [token, adminPage, productStoreEnabled]);

return(

<Toaster
position="top-right"
toastOptions={{
style:{
background:"#333",
color:"#fff"
}
}}
/>

)

}

export default NotificationProvider;
