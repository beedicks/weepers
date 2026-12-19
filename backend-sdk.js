/* ==========================================================================
   WEEPERS BACKEND CLIENT SDK (Auth, PostGIS Queries, Claims & Matchmaking)
   Copyright © 2026 Weepers LLC. All Rights Reserved.
   ========================================================================== */

// Columns anyone may read. The answer, stash location and payment handles are
// only returned by the claim_item() database function after a correct answer
// (see supabase/security.sql).
const PUBLIC_ITEM_COLUMNS = 'id,user_id,type,title,category,image,lat,lng,time_ago,finder_name,finder_aura,description,return_method,verification_q,stash_expires,bounty,safe_zone_name,status,created_at';

const PUBLIC_ITEM_FIELDS = ['id', 'type', 'title', 'category', 'image', 'lat', 'lng', 'timeAgo', 'finderName', 'weeperName', 'finderAura', 'description', 'returnMethod', 'verificationQ', 'stashExpires', 'status'];

const normalizeAnswer = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();

class WeepersSDK {
  constructor(config = {}) {
    // Cloud sync is optional. Put your own Supabase URL and anon key in
    // config.js (copy config.example.js); without it the app runs in local
    // demo mode and keeps everything in this browser.
    const cfg = window.WEEPERS_CONFIG || {};
    this.supabaseUrl = (config.supabaseUrl || cfg.SUPABASE_URL || '').replace(/\/+$/, '');
    this.supabaseKey = config.supabaseKey || cfg.SUPABASE_KEY || '';
    this.cloudEnabled = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(this.supabaseUrl) && this.supabaseKey.length > 20;
    if (!this.cloudEnabled) { this.supabaseUrl = ''; this.supabaseKey = ''; }
    
    let storedUser = null;
    try {
      storedUser = JSON.parse(localStorage.getItem('weepers_auth_user'));
      if (storedUser && (storedUser.email === 'alex.rivera@weepers.org' || storedUser.id === 'usr-alex-rivera-101')) {
        localStorage.removeItem('weepers_auth_user');
        storedUser = null;
      }
    } catch (e) { storedUser = null; }

    this.currentUser = storedUser || {
      isGuest: true,
      id: 'usr-guest-' + Math.random().toString(36).substr(2, 6),
      full_name: 'Community Explorer',
      email: 'explorer@weepers.org',
      aura_score: 5.00,
      verified_returns_count: 0,
      venmo_handle: '',
      cashapp_handle: ''
    };

    this.matchListeners = [];
    this.purgeLegacyTestItems();

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.syncChannel = new BroadcastChannel('weepers_realtime_sync');
        this.syncChannel.onmessage = (event) => {
          if (event.data && event.data.type === 'REFRESH_FEED') {
            if (window.app && typeof window.app.renderFeed === 'function') {
              window.app.renderFeed();
            }
          }
        };
      } catch (e) {}
    }
  }

  // Clears old demo items from this browser only. (It used to send DELETE
  // requests to the cloud database on every page load.)
  async purgeLegacyTestItems() {
    try {
      const legacy = /glasses|marbles|ray-ban|bellroy/i;
      const items = JSON.parse(localStorage.getItem('weepers_items')) || [];
      const kept = items.filter(i => !(['item-1', 'item-2', 'item-3'].includes(i.id) || legacy.test(i.title || '')));
      if (kept.length !== items.length) localStorage.setItem('weepers_items', JSON.stringify(kept));
    } catch (e) { /* ignore unreadable local data */ }
  }

  // --- AUTHENTICATION APIS ---
  async getCurrentUser() {
    return this.currentUser;
  }

  async signIn(email, password) {
    this.currentUser = {
      id: 'usr-' + Math.random().toString(36).substr(2, 9),
      email: email,
      full_name: email.split('@')[0],
      aura_score: 5.0,
      verified_returns_count: 0,
      venmo_handle: '',
      cashapp_handle: ''
    };
    localStorage.setItem('weepers_auth_user', JSON.stringify(this.currentUser));
    return { user: this.currentUser, error: null };
  }

  async updateProfile(profileData) {
    this.currentUser = { ...this.currentUser, ...profileData };
    localStorage.setItem('weepers_auth_user', JSON.stringify(this.currentUser));

    // Profile edits stay in this browser. Writing them to the shared users
    // table without real sign-in would let anyone overwrite anyone's
    // payment handles.
    return { user: this.currentUser, success: true };
  }

  // --- SPATIAL RADIUS QUERIES (0.5 mi to 25 mi) WITH LIVE CLOUD DB SYNC ---
  async getItemsWithinRadius({ userLat, userLng, radiusMiles, category = 'all', type = 'all', searchQuery = '' }) {
    let allItems = JSON.parse(localStorage.getItem('weepers_items')) || [];

    // Fetch live items from Supabase Cloud DB
    if (this.supabaseUrl && this.supabaseKey) {
      try {
        let response = await fetch(`${this.supabaseUrl}/rest/v1/weepers_items?select=${PUBLIC_ITEM_COLUMNS}&order=created_at.desc`, {
          headers: {
            'apikey': this.supabaseKey,
            'Authorization': `Bearer ${this.supabaseKey}`,
            'Content-Type': 'application/json'
          }
        });

        if (response.status === 401 || response.status === 400) {
          response = await fetch(`${this.supabaseUrl}/rest/v1/weepers_items?select=${PUBLIC_ITEM_COLUMNS}&order=created_at.desc`, {
            headers: {
              'apikey': this.supabaseKey,
              'Content-Type': 'application/json'
            }
          });
        }

        if (response.ok) {
          const cloudItems = await response.json();
          if (Array.isArray(cloudItems) && cloudItems.length > 0) {
            // Merge cloud items with local items, removing duplicates by ID and purging legacy test items
            const itemMap = new Map();
            allItems.forEach(i => itemMap.set(i.id, i));
            cloudItems.forEach(i => {
              const itemLat = parseFloat(i.lat || i.latitude || userLat);
              const itemLng = parseFloat(i.lng || i.longitude || userLng);

              const normalized = {
                ...i,
                lat: isNaN(itemLat) ? userLat : itemLat,
                lng: isNaN(itemLng) ? userLng : itemLng,
                title: i.title || i.item_name || 'Found Property',
                description: i.description || i.details || '',
                category: i.category || 'other',
                type: i.type || 'found',
                finderName: i.finderName || i.finder_name || i.weeperName || i.weeper_name || i.user_name || 'Community Member',
                weeperName: i.weeperName || i.weeper_name || i.finderName || i.finder_name || i.user_name || 'Community Member',
                finderAura: i.finderAura || i.finder_aura || '5.00 ★',
                verificationQ: i.verificationQ || i.verification_q || i.question || 'Can you describe distinguishing marks?',
                verificationA: undefined,
                fromCloud: true,
                returnMethod: i.returnMethod || i.return_method || 'safezone'
              };
              itemMap.set(i.id, normalized);
            });
            allItems = Array.from(itemMap.values());
          }
        }
      } catch (err) {
        console.warn('Supabase cloud fetch fallback to local:', err);
      }
    }

    // Fetch live items from Vercel Serverless Broadcast API fallback
    try {
      const vercelRes = await fetch('/api/items');
      if (vercelRes.ok) {
        const vItems = await vercelRes.json();
        if (Array.isArray(vItems) && vItems.length > 0) {
          const itemMap = new Map();
          allItems.forEach(i => itemMap.set(i.id, i));
          vItems.forEach(i => { if (i && i.id) itemMap.set(i.id, { ...i, verificationA: undefined, fromCloud: true }); });
          allItems = Array.from(itemMap.values());
        }
      }
    } catch (e) {}

    // Purge sample / test items (Sarah Jenkins, Marcus Vance, David Miller, Alex Rivera, item-1, item-2, item-3)
    allItems = allItems.filter(i => {
      const id = (i.id || '').toLowerCase();
      const title = (i.title || '').toLowerCase();
      const finder = (i.finderName || i.finder_name || '').toLowerCase();
      const weeper = (i.weeperName || i.weeper_name || '').toLowerCase();

      const isSample = id === 'item-1' || id === 'item-2' || id === 'item-3' ||
        finder.includes('sarah') || finder.includes('marcus') || finder.includes('alex') ||
        weeper.includes('david') || weeper.includes('alex') ||
        title.includes('test glasses') || title.includes('marbles') || title.includes('ray-ban') || title.includes('bellroy');

      return !isSample;
    });
    localStorage.setItem('weepers_items', JSON.stringify(allItems.slice(0, 50)));

    const filtered = allItems.filter(item => {
      const iLat = parseFloat(item.lat || userLat);
      const iLng = parseFloat(item.lng || userLng);
      
      // Calculate spherical distance (Haversine formula in miles)
      const dMiles = isNaN(iLat) || isNaN(iLng) ? 0.1 : this.calculateHaversineDistance(userLat, userLng, iLat, iLng);
      item.distanceMiles = parseFloat(dMiles.toFixed(1));

      // If user typed an explicit search query (e.g. 'watch'), extend search radius tolerance to 50 miles for direct keyword matches
      const effectiveRadius = (searchQuery && searchQuery.trim().length > 0) ? Math.max(radiusMiles, 50.0) : radiusMiles;

      const matchRadius = item.distanceMiles <= effectiveRadius;
      const matchCategory = (category === 'all') || (item.category === category);
      const matchType = (type === 'all') || (item.type === type);
      const matchSearch = searchQuery === '' ||
        this.isFuzzyMatch(searchQuery, `${item.title || ''} ${item.description || ''} ${item.category || ''}`);

      return matchRadius && matchCategory && matchType && matchSearch;
    });

    // Sort by distance ascending
    filtered.sort((a, b) => a.distanceMiles - b.distanceMiles);

    return { data: filtered, count: filtered.length, error: null };
  }

  // --- LEVENSHTEIN EDIT DISTANCE FOR TYPO TOLERANT FUZZY SEARCH ---
  calculateLevenshteinDistance(a, b) {
    const matrix = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
    for (let i = 0; i <= a.length; i++) matrix[i][0] = i;
    for (let j = 0; j <= b.length; j++) matrix[0][j] = j;

    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        matrix[i][j] = Math.min(
          matrix[i - 1][j] + 1,       // deletion
          matrix[i][j - 1] + 1,       // insertion
          matrix[i - 1][j - 1] + cost // substitution
        );
      }
    }
    return matrix[a.length][b.length];
  }

  // --- SMART SPELLING-TOLERANT FUZZY MATCHER WITH SYNONYMS ---
  isFuzzyMatch(query, text) {
    if (!query || !query.trim()) return true;
    if (!text) return false;

    // Replace non-alphanumeric punctuation with spaces to avoid joining words
    const cleanQ = query.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const cleanT = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

    if (!cleanQ) return true;

    // 1. Direct Substring Match (Case-Insensitive)
    if (cleanT.includes(cleanQ)) return true;

    // 2. Tokenized Substring & Synonym Matcher
    const qWords = cleanQ.split(' ').filter(w => w.length > 0);
    const tWords = cleanT.split(' ').filter(w => w.length > 0);

    const synonyms = {
      'wallet': ['wlet', 'walet', 'wallt', 'walett', 'purse', 'billfold', 'cardholder', 'pocketbook', 'walets'],
      'sunglasses': ['sunglases', 'sunglass', 'sunglss', 'shades', 'specs', 'glasses', 'rayban', 'ray-ban', 'eyewear'],
      'keys': ['keis', 'kye', 'keyz', 'fob', 'keychain', 'keyring', 'keies'],
      'phone': ['ipone', 'iphone', 'phne', 'cell', 'mobile', 'smartphone'],
      'bag': ['backpack', 'tote', 'duffel', 'purse', 'handbag', 'satchel'],
      'jewelry': ['watch', 'ring', 'necklace', 'bracelet', 'gem', 'rolex', 'gold']
    };

    return qWords.every(qWord => {
      // Direct word match
      if (tWords.some(tWord => tWord.includes(qWord) || qWord.includes(tWord))) return true;

      // Synonym match
      for (const [key, aliases] of Object.entries(synonyms)) {
        if (qWord === key || aliases.includes(qWord)) {
          if (cleanT.includes(key) || aliases.some(a => cleanT.includes(a))) return true;
        }
      }

      // Levenshtein edit distance check
      const maxDist = qWord.length <= 4 ? 1 : 2;
      return tWords.some(tWord => {
        if (Math.abs(tWord.length - qWord.length) > maxDist) return false;
        return this.calculateLevenshteinDistance(qWord, tWord) <= maxDist;
      });
    });
  }

  generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  isValidUUID(str) {
    return typeof str === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
  }

  // --- CREATE FOUND OR LOST ITEM (Syncs to Supabase Cloud DB) ---
  async createItem(itemPayload) {
    let allItems = JSON.parse(localStorage.getItem('weepers_items')) || [];

    const itemId = this.isValidUUID(itemPayload.id) ? itemPayload.id : this.generateUUID();
    const userId = this.isValidUUID(this.currentUser?.id) ? this.currentUser.id : null;
    const auraFormatted = parseFloat(this.currentUser?.aura_score || 5.0).toFixed(2);

    const newItem = {
      id: itemId,
      user_id: userId,
      type: itemPayload.type || 'found',
      title: itemPayload.title || 'Found Property',
      category: itemPayload.category || 'other',
      image: itemPayload.image || 'no-photo',
      lat: parseFloat(itemPayload.lat || 40.7812),
      lng: parseFloat(itemPayload.lng || -73.9665),
      timeAgo: itemPayload.timeAgo || 'Just now',
      time_ago: itemPayload.timeAgo || 'Just now',
      finderName: this.currentUser?.full_name || 'Community Member',
      finder_name: this.currentUser?.full_name || 'Community Member',
      weeperName: this.currentUser?.full_name || 'Community Member',
      weeper_name: this.currentUser?.full_name || 'Community Member',
      finderAura: `${auraFormatted} ★`,
      finder_aura: `${auraFormatted} ★`,
      description: itemPayload.description || 'Item description',
      returnMethod: itemPayload.returnMethod || 'safezone',
      return_method: itemPayload.returnMethod === 'stash' ? 'stash' : 'safezone',
      verificationQ: itemPayload.verificationQ || 'Can you describe distinguishing marks?',
      verification_q: itemPayload.verificationQ || 'Can you describe distinguishing marks?',
      verificationA: normalizeAnswer(itemPayload.verificationA),
      verification_a: normalizeAnswer(itemPayload.verificationA),
      stashPhoto: itemPayload.stashPhoto || 'assets/stash_bench.jpg',
      stash_photo: (itemPayload.stashPhoto && itemPayload.stashPhoto.length < 50000) ? itemPayload.stashPhoto : 'assets/stash_bench.jpg',
      stashMicroDesc: itemPayload.stashMicroDesc || 'Tucked safely near venue location pin',
      stash_micro_desc: itemPayload.stashMicroDesc || 'Tucked safely near venue location pin',
      stashExpires: itemPayload.stashExpires || '24h remaining',
      stash_expires: itemPayload.stashExpires || '24h remaining',
      venmo: itemPayload.venmo || '',
      cashapp: itemPayload.cashapp || '',
      status: 'active'
    };

    allItems.unshift(newItem);
    localStorage.setItem('weepers_items', JSON.stringify(allItems));

    if (this.syncChannel) {
      try { this.syncChannel.postMessage({ type: 'REFRESH_FEED', item: newItem }); } catch (e) {}
    }

    // Post clean PostgreSQL schema object to Supabase Cloud DB
    if (this.supabaseUrl && this.supabaseKey) {
      try {
        const cloudPayload = {
          id: newItem.id,
          user_id: newItem.user_id,
          type: newItem.type,
          title: newItem.title,
          category: newItem.category,
          image: (newItem.image && newItem.image.length < 50000) ? newItem.image : 'no-photo',
          lat: newItem.lat,
          lng: newItem.lng,
          time_ago: newItem.time_ago,
          finder_name: newItem.finder_name,
          finder_aura: newItem.finder_aura,
          description: newItem.description,
          return_method: newItem.return_method,
          verification_q: newItem.verification_q,
          verification_a: newItem.verification_a,
          stash_photo: (newItem.stash_photo && newItem.stash_photo.length < 50000) ? newItem.stash_photo : 'assets/stash_bench.jpg',
          stash_micro_desc: newItem.stash_micro_desc,
          stash_expires: newItem.stash_expires,
          bounty: newItem.bounty || null,
          safe_zone_name: newItem.safeZoneName || null,
          safe_zone_address: newItem.safeZoneAddress || null,
          venmo: newItem.venmo || null,
          cashapp: newItem.cashapp || null,
          status: 'active'
        };

        let res = await fetch(`${this.supabaseUrl}/rest/v1/weepers_items`, {
          method: 'POST',
          headers: {
            'apikey': this.supabaseKey,
            'Authorization': `Bearer ${this.supabaseKey}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=minimal'
          },
          body: JSON.stringify(cloudPayload)
        });

        if (res.status === 401 || res.status === 400) {
          res = await fetch(`${this.supabaseUrl}/rest/v1/weepers_items`, {
            method: 'POST',
            headers: {
              'apikey': this.supabaseKey,
              'Content-Type': 'application/json',
              'Prefer': 'return=minimal'
            },
            body: JSON.stringify(cloudPayload)
          });
        }

        if (!res.ok) {
          console.warn('Supabase cloud insert response error:', res.status, await res.text());
        } else {
          console.log('✅ Successfully published item to Supabase Cloud DB:', newItem.title);
        }
      } catch (cloudErr) {
        console.warn('Supabase cloud insert fetch exception:', cloudErr);
      }
    }

    // Post to Vercel Serverless Broadcast API Fallback
    try {
      await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Public fields only: the answer and return details stay private.
        body: JSON.stringify(Object.fromEntries(PUBLIC_ITEM_FIELDS.map(k => [k, newItem[k]])))
      });
    } catch (e) {}

    // Run Automated Matchmaker in background
    this.runAutomatedMatchmaker(newItem, allItems);

    return { data: newItem, error: null };
  }

  // --- DELETE POST (ALLOW USERS TO REMOVE POSTS THEY FOUND THEMSELVES) ---
  async deleteItem(itemId) {
    let allItems = JSON.parse(localStorage.getItem('weepers_items')) || [];
    allItems = allItems.filter(i => i.id !== itemId);
    localStorage.setItem('weepers_items', JSON.stringify(allItems));
    // Cloud rows aren't deleted from the browser: without real sign-in there
    // is no way to prove the post is yours, so the database refuses deletes
    // (see supabase/security.sql). Mark it removed in the database instead
    // once accounts use Supabase Auth.
    return { success: true };
  }

  // --- BLIND CLAIM VERIFICATION ---
  // The answer has to match (ignoring case, spacing and punctuation). Cloud
  // items are checked inside the database by claim_item(), so the answer and
  // the private return details never reach anyone who hasn't answered.
  async submitClaim({ itemId, answer }) {
    this.claimAttempts = this.claimAttempts || {};
    const tries = (this.claimAttempts[itemId] || 0) + 1;
    this.claimAttempts[itemId] = tries;
    if (tries > 5) return { success: false, error: 'Too many attempts on this item. Try again later.' };

    const submitted = normalizeAnswer(answer);
    if (!submitted) return { success: false, error: 'Please type an answer.' };

    let allItems = JSON.parse(localStorage.getItem('weepers_items')) || [];
    const item = allItems.find(i => i.id === itemId);

    if (this.supabaseUrl && this.supabaseKey && (!item || item.fromCloud || !item.verificationA)) {
      try {
        const res = await fetch(`${this.supabaseUrl}/rest/v1/rpc/claim_item`, {
          method: 'POST',
          headers: {
            'apikey': this.supabaseKey,
            'Authorization': `Bearer ${this.supabaseKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ p_item_id: itemId, p_answer: submitted })
        });
        const rows = res.ok ? await res.json() : [];
        const row = Array.isArray(rows) ? rows[0] : rows;
        if (row && row.matched) {
          return {
            success: true,
            unlockedData: {
              returnMethod: row.return_method,
              stashPhoto: row.stash_photo || 'assets/stash_bench.jpg',
              stashMicroDesc: row.stash_micro_desc || '',
              stashExpires: row.stash_expires || '',
              safeZoneName: row.safe_zone_name || '',
              safeZoneAddress: row.safe_zone_address || '',
              venmo: row.venmo || '',
              cashapp: row.cashapp || ''
            }
          };
        }
        return { success: false, error: 'Verification answer did not match description' };
      } catch (e) {
        return { success: false, error: 'Could not reach the server to check your answer.' };
      }
    }

    if (!item) return { success: false, error: 'Item not found' };

    const expected = normalizeAnswer(item.verificationA);
    if (expected && submitted === expected) {
      return {
        success: true,
        unlockedData: {
          returnMethod: item.returnMethod,
          stashPhoto: item.stashPhoto || 'assets/stash_bench.jpg',
          stashMicroDesc: item.stashMicroDesc || '',
          stashExpires: item.stashExpires || '',
          safeZoneName: item.safeZoneName || '',
          safeZoneAddress: item.safeZoneAddress || '',
          venmo: item.venmo || '',
          cashapp: item.cashapp || ''
        }
      };
    }
    return { success: false, error: 'Verification answer did not match description' };
  }

  // --- AUTOMATED MATCHMAKING ENGINE ---
  runAutomatedMatchmaker(newItem, allItems) {
    const oppositeType = newItem.type === 'found' ? 'lost' : 'found';

    const potentialMatches = allItems.filter(other => {
      if (other.id === newItem.id) return false;
      if (other.type !== oppositeType) return false;
      if (other.category !== newItem.category) return false;

      const dist = this.calculateHaversineDistance(newItem.lat, newItem.lng, other.lat, other.lng);
      return dist <= 1.5; // Within 1.5 miles
    });

    if (potentialMatches.length > 0) {
      const match = potentialMatches[0];
      const matchAlert = {
        id: 'match-' + Date.now(),
        matchScore: 92,
        foundTitle: newItem.type === 'found' ? newItem.title : match.title,
        lostTitle: newItem.type === 'lost' ? newItem.title : match.title,
        distanceMiles: this.calculateHaversineDistance(newItem.lat, newItem.lng, match.lat, match.lng).toFixed(1)
      };

      // Notify registered match listeners
      this.matchListeners.forEach(cb => cb(matchAlert));
    }
  }

  subscribeToMatchAlerts(callback) {
    this.matchListeners.push(callback);
  }

  // --- HAVERSINE SPATIAL DISTANCE CALCULATOR ---
  calculateHaversineDistance(lat1, lon1, lat2, lon2) {
    const R = 3958.8; // Earth radius in miles
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }
}

// Global SDK instance
window.weepersSDK = new WeepersSDK();
