// src/supabaseClient.js
const SUPABASE_URL = "https://poccjhffwbaxojsaxjak.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_yryOLE6DaVBvAWzpAVxVUQ_05NFAUTp";

(function initSupabase() {
  try {
    let lib = window.supabase;
    if (!lib) {
      // Intentar otras formas comunes
      lib = window._supabase || window.Supabase || null;
    }
    if (!lib) {
      console.error('Supabase library not loaded. window.supabase is undefined');
      return;
    }
    const createClient =
      (typeof lib.createClient === 'function' && lib.createClient) ||
      (lib.default && typeof lib.default.createClient === 'function' && lib.default.createClient) ||
      (typeof lib === 'function' && lib); // por si acaso
    if (typeof createClient !== 'function') {
      console.error('createClient not found', lib);
      return;
    }
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    window.sb = supabase;
    console.log('Supabase client initialized');
  } catch (e) {
    console.error('Error initializing Supabase:', e);
  }
})();
