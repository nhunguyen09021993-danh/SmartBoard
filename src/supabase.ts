import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Mặc định sử dụng Project Supabase của bạn (hoặc ghi đè bằng biến môi trường VITE_SUPABASE_* trên Vercel nếu muốn)
const DEFAULT_SUPABASE_URL = 'https://byyeaxgsgoasolfzsxbj.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ5eWVheGdzZ29hc29sZnpzeGJqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3NTg0MzEsImV4cCI6MjExMTMzNDQzMX0.WLgzhnCNcesJDsbFTF9hlb82pVi1T_Q2Pxbs3xJRu1c';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY).trim();

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('https://') &&
    !supabaseUrl.includes('YOUR_SUPABASE')
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      realtime: {
        params: {
          eventsPerSecond: 20,
        },
      },
    })
  : null;
