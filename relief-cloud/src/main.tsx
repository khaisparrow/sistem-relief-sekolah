import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {TeacherPortal} from './pages/TeacherPortal';
import { App } from './pages/App';
import '@fontsource-variable/inter/wght.css';
import './styles.css';
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 5000 }, mutations: { retry: false } } });
createRoot(document.getElementById('root')!).render(<React.StrictMode><QueryClientProvider client={queryClient}>{location.pathname.replace(/\/$/,'')==='/guru'?<TeacherPortal/>:<App />}</QueryClientProvider></React.StrictMode>);
