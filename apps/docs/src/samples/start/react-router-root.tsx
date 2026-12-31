import { stephook } from '@stephook/sdk/browser';
import { useEffect } from 'react';
import { Outlet } from 'react-router';

export default function App() {
  useEffect(() => {
    stephook.init({ siteKey: 'us1_abc123' });
  }, []);
  return <Outlet />;
}
