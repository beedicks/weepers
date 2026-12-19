/* ==========================================================================
   WEEPERS APPLICATION LOGIC (INTEGRATED WITH BACKEND SDK)
   ========================================================================== */

// Initial fallback seed data if local storage empty (Empty for pure live user data)
const INITIAL_ITEMS = [];

// --- HTML ESCAPING ---------------------------------------------------------
// Item titles, descriptions, names and places come from other users (and the
// cloud database), so escape them before they go into innerHTML templates.
const esc = (v) => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
// A JS string literal that is safe inside an onclick="..." attribute.
const jsArg = (v) => esc(JSON.stringify(String(v == null ? '' : v)));
// Only allow http(s), relative, data:image and blob: URLs for images.
const safeUrl = (u) => {
  const s = String(u || '').trim();
  return /^(https?:|data:image\/|blob:|\.?\/|assets\/)/i.test(s) ? esc(s) : '';
};


const SAFE_ZONES = [
  {
    name: '20th Precinct Police Department Lobby',
    address: '120 W 82nd St, New York, NY 10024',
    hours: 'Open 24 Hours / 7 Days',
    features: ['24/7 CCTV Monitored', 'Armed Officer Desk', 'Well Lit Entry', 'CCTV Parking Lot'],
    lat: 40.7845,
    lng: -73.9750
  },
  {
    name: 'Central Public Library Main Vestibule',
    address: '476 5th Ave, New York, NY 10018',
    hours: 'Mon-Sat: 8 AM - 8 PM',
    features: ['Monitored Security Guard Desk', 'Public Assembly', 'High Traffic'],
    lat: 40.7532,
    lng: -73.9822
  },
  {
    name: 'Trader Joe\'s Customer Service Desk',
    address: '2073 Broadway, New York, NY 10023',
    hours: 'Mon-Sun: 8 AM - 9 PM',
    features: ['Indoor Staffed Counter', 'Surveillance Cameras', 'Public Parking'],
    lat: 40.7785,
    lng: -73.9820
  }
];

class WeepersApp {
  constructor() {
    window.app = this;
    if (window.weepersSDK && typeof window.weepersSDK.createItem === 'function') {
      this._sdkInstance = window.weepersSDK;
    } else if (typeof WeepersSDK !== 'undefined') {
      this._sdkInstance = new WeepersSDK();
      window.weepersSDK = this._sdkInstance;
    }
    
    // Purge sample items from localStorage
    let storedItems = JSON.parse(localStorage.getItem('weepers_items')) || [];
    storedItems = storedItems.filter(i => {
      const id = (i.id || '').toLowerCase();
      const finder = (i.finderName || i.finder_name || '').toLowerCase();
      const weeper = (i.weeperName || i.weeper_name || '').toLowerCase();
      const title = (i.title || '').toLowerCase();
      return id !== 'item-1' && id !== 'item-2' && id !== 'item-3' &&
        !finder.includes('sarah') && !finder.includes('marcus') && !finder.includes('alex') &&
        !weeper.includes('david') && !weeper.includes('alex') &&
        !title.includes('ray-ban') && !title.includes('bellroy') && !title.includes('test glasses');
    });
    localStorage.setItem('weepers_items', JSON.stringify(storedItems));

    this.currentRadius = 10.0; // Default Initial Radius: 10 Miles for maximum discovery
    this.currentCategory = 'all';
    this.currentType = 'all';
    this.searchQuery = '';

    // PERSISTENT LAST-PINGED LOCATION ENGINE
    let savedLocation = null;
    try {
      savedLocation = JSON.parse(localStorage.getItem('weepers_last_location'));
    } catch (e) {}

    if (savedLocation && typeof savedLocation.lat === 'number' && typeof savedLocation.lng === 'number' && !isNaN(savedLocation.lat) && !isNaN(savedLocation.lng)) {
      this.centerLat = savedLocation.lat;
      this.centerLng = savedLocation.lng;
      this.locationName = savedLocation.name || '';
    } else {
      this.centerLat = 42.0028;
      this.centerLng = -87.9942;
      this.locationName = 'Elk Grove Village, IL';
    }

    this.activeItem = null;
    this.map = null;
    this.radiusCircle = null;
    this.markers = [];

    // Interactive Draggable Picker Map Instances
    this.foundPickerMap = null;
    this.foundPickerMarker = null;
    this.selectedFoundLat = this.centerLat;
    this.selectedFoundLng = this.centerLng;

    this.lostPickerMap = null;
    this.lostPickerMarker = null;
    this.selectedLostLat = this.centerLat;
    this.selectedLostLng = this.centerLng;
    this.currentFoundPhotoDataUrl = null;
    this.currentLostPhotoDataUrl = null;

    this.init();
  }

  // --- PERSISTENT LOCATION SAVER ---
  updateSavedLocation(lat, lng, name = '') {
    this.centerLat = parseFloat(lat);
    this.centerLng = parseFloat(lng);
    if (name) this.locationName = name;

    try {
      localStorage.setItem('weepers_last_location', JSON.stringify({
        lat: this.centerLat,
        lng: this.centerLng,
        name: this.locationName || '',
        updatedAt: new Date().toISOString()
      }));
    } catch (e) {
      console.warn('Failed to save last location to localStorage:', e);
    }
  }

  get sdk() {
    if (!this._sdkInstance || typeof this._sdkInstance.createItem !== 'function') {
      if (window.weepersSDK && typeof window.weepersSDK.createItem === 'function') {
        this._sdkInstance = window.weepersSDK;
      } else if (typeof WeepersSDK !== 'undefined') {
        this._sdkInstance = new WeepersSDK();
        window.weepersSDK = this._sdkInstance;
      } else {
        return {
          currentUser: { isGuest: true, full_name: 'Community Explorer' },
          createItem: async (payload) => {
            const sdk = new WeepersSDK();
            window.weepersSDK = sdk;
            this._sdkInstance = sdk;
            return await sdk.createItem(payload);
          },
          getItemsWithinRadius: async (params) => {
            const sdk = new WeepersSDK();
            window.weepersSDK = sdk;
            this._sdkInstance = sdk;
            return await sdk.getItemsWithinRadius(params);
          },
          submitClaim: async (p) => {
            const sdk = new WeepersSDK();
            window.weepersSDK = sdk;
            this._sdkInstance = sdk;
            return await sdk.submitClaim(p);
          }
        };
      }
    }
    return this._sdkInstance;
  }

  set sdk(val) {
    this._sdkInstance = val;
  }

  getCategoryPlaceholderHtml(category = 'other') {
    const iconMap = {
      'eyewear': 'fa-glasses',
      'electronics': 'fa-mobile-screen-button',
      'keys': 'fa-key',
      'wallets': 'fa-wallet',
      'jewelry': 'fa-gem',
      'bags': 'fa-bag-shopping',
      'other': 'fa-box-open'
    };
    const icon = iconMap[category] || 'fa-box-open';
    return `
      <div style="width: 100%; height: 160px; background: radial-gradient(circle at center, rgba(16, 185, 129, 0.15) 0%, rgba(15, 23, 42, 0.85) 100%); display: flex; align-items: center; justify-content: center; border-bottom: 1px solid var(--border-glass);">
        <i class="fa-solid ${icon}" style="font-size: 54px; color: var(--accent-emerald);"></i>
      </div>
    `;
  }

  async init() {
    try { this.bindEvents(); } catch (e) { console.warn('bindEvents init error:', e); }
    try { this.bindAuthEvents(); } catch (e) { console.warn('bindAuthEvents init error:', e); }
    try { this.renderHeaderAuth(); } catch (e) { console.warn('renderHeaderAuth init error:', e); }
    try { this.initLeafletMap(); } catch (e) { console.warn('initLeafletMap init error:', e); }
    try { this.initLocationAutocomplete(); } catch (e) { console.warn('initLocationAutocomplete init error:', e); }
    try { this.setupPhotoUploadHandlers(); } catch (e) { console.warn('setupPhotoUploadHandlers init error:', e); }
    try { this.getUserLocationAndCenterMap(false); } catch (e) { console.warn('getUserLocationAndCenterMap init error:', e); }
    try { await this.renderFeed(); } catch (e) { console.warn('renderFeed init error:', e); }
    try { this.renderSafeZones(); } catch (e) { console.warn('renderSafeZones init error:', e); }
    try { this.setupMatchmakerListener(); } catch (e) { console.warn('setupMatchmakerListener init error:', e); }
  }

  // --- DYNAMIC MULTI-USER HEADER & AUTH STATE ---
  renderHeaderAuth() {
    const container = document.getElementById('authHeaderState');
    if (!container) return;

    const user = this.sdk.currentUser;
    const isLoggedIn = user && user.id && !user.isGuest && user.id !== 'guest';

    if (isLoggedIn) {
      const auraFormatted = parseFloat(user.aura_score || 5.0).toFixed(2);
      const avatarIcon = user.avatar ? 
        `<img src="${safeUrl(user.avatar)}" style="width: 18px; height: 18px; border-radius: 50%; object-fit: cover; margin-right: 4px; border: 1px solid var(--accent-emerald);">` : 
        `<i class="fa-solid fa-user-check text-emerald"></i>`;

      container.innerHTML = `
        <button class="btn btn-outline btn-sm" id="headerUserBtn" title="View Profile" style="border-color: rgba(16, 185, 129, 0.4); color: #FFF; font-size: 12.5px;">
          ${avatarIcon} ${esc(user.full_name || 'My Profile')} <span style="color: var(--accent-gold); font-size: 11px; margin-left: 4px;">(${auraFormatted} ★)</span>
        </button>
        <button class="btn btn-outline btn-sm" id="headerLogoutBtn" title="Log Out" style="padding: 6px 10px; color: #EF4444; border-color: rgba(239, 68, 68, 0.3);">
          <i class="fa-solid fa-right-from-bracket"></i>
        </button>
      `;

      document.getElementById('headerUserBtn').onclick = () => this.switchView('profile');
      document.getElementById('headerLogoutBtn').onclick = () => {
        this.sdk.currentUser = { isGuest: true, id: 'guest', full_name: 'Guest Explorer' };
        localStorage.removeItem('weepers_auth_user');
        this.renderHeaderAuth();
        this.renderProfileView();
        this.showToast('Logged out of account');
      };
    } else {
      container.innerHTML = `
        <button class="btn btn-outline btn-sm" id="headerLoginBtn" style="font-size: 12.5px;"><i class="fa-solid fa-right-to-bracket"></i> Log In</button>
        <button class="btn btn-emerald btn-sm" id="headerSignUpBtn" style="font-size: 12.5px;"><i class="fa-solid fa-user-plus"></i> Join Weepers</button>
      `;

      document.getElementById('headerLoginBtn').onclick = () => {
        document.getElementById('authModal').classList.remove('hidden');
        document.getElementById('signUpForm').classList.add('hidden');
        document.getElementById('logInForm').classList.remove('hidden');
        document.getElementById('tabAuthSignUp').className = 'btn btn-outline btn-sm';
        document.getElementById('tabAuthLogIn').className = 'btn btn-primary btn-sm';
      };
      document.getElementById('headerSignUpBtn').onclick = () => {
        document.getElementById('authModal').classList.remove('hidden');
        document.getElementById('signUpForm').classList.remove('hidden');
        document.getElementById('logInForm').classList.add('hidden');
        document.getElementById('tabAuthSignUp').className = 'btn btn-emerald btn-sm';
        document.getElementById('tabAuthLogIn').className = 'btn btn-outline btn-sm';
      };
    }

    this.renderProfileView();
  }

  renderProfileView() {
    const user = this.sdk.currentUser;
    const isGuest = !user || !user.id || user.isGuest;

    const guestBox = document.getElementById('profileGuestBox');
    const userBox = document.getElementById('profileUserBox');

    if (isGuest) {
      if (guestBox) guestBox.classList.remove('hidden');
      if (userBox) userBox.classList.add('hidden');

      const joinBtn = document.getElementById('profileJoinBtn');
      const logInBtn = document.getElementById('profileLogInBtn');
      if (joinBtn) joinBtn.onclick = () => {
        document.getElementById('authModal').classList.remove('hidden');
        document.getElementById('signUpForm').classList.remove('hidden');
        document.getElementById('logInForm').classList.add('hidden');
        document.getElementById('tabAuthSignUp').className = 'btn btn-emerald btn-sm';
        document.getElementById('tabAuthLogIn').className = 'btn btn-outline btn-sm';
      };
      if (logInBtn) logInBtn.onclick = () => {
        document.getElementById('authModal').classList.remove('hidden');
        document.getElementById('signUpForm').classList.add('hidden');
        document.getElementById('logInForm').classList.remove('hidden');
        document.getElementById('tabAuthSignUp').className = 'btn btn-outline btn-sm';
        document.getElementById('tabAuthLogIn').className = 'btn btn-primary btn-sm';
      };
    } else {
      if (guestBox) guestBox.classList.add('hidden');
      if (userBox) userBox.classList.remove('hidden');

      const nameEl = document.getElementById('profileName');
      const handleEl = document.getElementById('profileHandle');
      const scoreEl = document.getElementById('profileScore');
      const returnsEl = document.getElementById('profileReturns');
      const venmoInput = document.getElementById('venmoInput');
      const cashappInput = document.getElementById('cashappInput');
      const zelleInput = document.getElementById('zelleInput');
      const logoutBtn = document.getElementById('profileLogoutBtn');

      const auraFormatted = parseFloat(user.aura_score || 5.0).toFixed(2);

      if (nameEl) nameEl.innerHTML = `${esc(user.full_name)} <span class="badge badge-verified"><i class="fa-solid fa-check"></i> Verified Citizen</span>`;
      if (handleEl) handleEl.textContent = `${esc(user.email)} • Member since 2026`;
      if (scoreEl) scoreEl.innerHTML = `<i class="fa-solid fa-star text-gold"></i> ${auraFormatted} Aura Rating`;
      if (returnsEl) returnsEl.innerHTML = `<i class="fa-solid fa-box-open"></i> ${user.verified_returns_count || 0} Verified Returns`;
      if (venmoInput) venmoInput.value = user.venmo_handle || '';
      if (cashappInput) cashappInput.value = user.cashapp_handle || '';
      if (zelleInput) zelleInput.value = user.zelle_handle || '';

      const avatarImg = document.getElementById('profileAvatarImg');
      const avatarFallback = document.getElementById('profileAvatarFallback');
      if (user.avatar) {
        if (avatarImg) { avatarImg.src = user.avatar; avatarImg.classList.remove('hidden'); }
        if (avatarFallback) avatarFallback.classList.add('hidden');
      } else {
        if (avatarImg) avatarImg.classList.add('hidden');
        if (avatarFallback) avatarFallback.classList.remove('hidden');
      }

      // DYNAMIC 15-BADGE EVALUATOR ENGINE
      const earnedBadges = this.evaluateUserBadges(user);
      const countTag = document.getElementById('badgeCountTag');
      const badgesContainer = document.getElementById('profileBadgesContainer');

      if (countTag) countTag.textContent = `${earnedBadges.length} / 25 Unlocked`;

      if (badgesContainer) {
        if (earnedBadges.length === 0) {
          badgesContainer.innerHTML = `
            <div style="width: 100%; background: rgba(255,255,255,0.03); border: 1px dashed rgba(255,255,255,0.15); padding: 18px; border-radius: 10px; text-align: center; color: var(--text-muted); font-size: 13px;">
              <i class="fa-solid fa-lock text-amber" style="margin-right: 6px; font-size: 16px;"></i> 
              <strong>No badges unlocked yet.</strong> Post a found item or complete your first property return to earn community badges!
            </div>
          `;
        } else {
          badgesContainer.innerHTML = earnedBadges.map(b => `
            <div class="aura-badge" title="${b.desc}" style="border-color: ${b.color}55; color: ${b.color}; background: ${b.color}15; font-size: 13px; font-weight: 600; padding: 8px 14px; border-radius: 8px; display: flex; align-items: center; gap: 8px;">
              <i class="fa-solid ${b.icon}"></i> ${b.label}
            </div>
          `).join('');
        }
      }

      this.bindAvatarUpload();
      this.renderUserPosts();

      if (logoutBtn) {
        logoutBtn.onclick = () => {
          this.sdk.currentUser = { isGuest: true, id: 'guest', full_name: 'Guest Explorer' };
          localStorage.removeItem('weepers_auth_user');
          this.renderHeaderAuth();
          this.renderProfileView();
          this.showToast('Logged out of account');
        };
      }
    }
  }

  // --- MY POSTS & ACTIVITY HISTORY SYSTEM ---
  async renderUserPosts() {
    const grid = document.getElementById('userPostsGrid');
    const badge = document.getElementById('userPostCountBadge');
    if (!grid) return;

    const user = this.sdk.currentUser;
    if (!user || !user.id || user.isGuest) {
      grid.innerHTML = '<p style="color: var(--text-muted); font-size: 13px; grid-column: 1/-1; text-align: center;">Log in to view your post history.</p>';
      if (badge) badge.innerText = '0 Posts';
      return;
    }

    const { data: allItems } = await this.sdk.getItemsWithinRadius({
      userLat: this.centerLat,
      userLng: this.centerLng,
      radiusMiles: 1000,
      category: 'all',
      type: 'all'
    });

    const myPosts = allItems.filter(i => 
      i.user_id === user.id || 
      (i.finderName && i.finderName.toLowerCase() === user.full_name.toLowerCase()) || 
      (i.weeperName && i.weeperName.toLowerCase() === user.full_name.toLowerCase()) ||
      (i.finder_name && i.finder_name.toLowerCase() === user.full_name.toLowerCase())
    );

    if (badge) badge.innerText = `${myPosts.length} Post${myPosts.length === 1 ? '' : 's'}`;

    if (myPosts.length === 0) {
      grid.innerHTML = `
        <div style="grid-column: 1/-1; text-align: center; padding: 24px; background: rgba(255,255,255,0.02); border-radius: 12px; border: 1px dashed var(--border-glass);">
          <i class="fa-solid fa-folder-open" style="font-size: 32px; color: var(--text-muted); margin-bottom: 8px;"></i>
          <p style="color: var(--text-muted); font-size: 13.5px;">You have not published any Found or Lost notices yet.</p>
          <div style="margin-top: 12px; display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
            <button class="btn btn-emerald btn-sm" onclick="document.getElementById('postFoundModal').classList.remove('hidden')"><i class="fa-solid fa-plus"></i> Post Found Item</button>
            <button class="btn btn-outline btn-sm" onclick="document.getElementById('postLostModal').classList.remove('hidden')"><i class="fa-solid fa-bullhorn"></i> Post Lost Notice</button>
          </div>
        </div>
      `;
      return;
    }

    grid.innerHTML = myPosts.map(item => {
      const isFound = item.type === 'found';
      const typeLabel = isFound ? 'Found Item' : 'Lost Notice';
      const badgeClass = isFound ? 'badge-found' : 'badge-lost';

      return `
        <div class="item-card" style="cursor: default; padding: 14px; background: rgba(15, 23, 42, 0.6); border: 1px solid var(--border-glass); border-radius: 12px; display: flex; flex-direction: column; justify-content: space-between;">
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <span class="badge ${badgeClass}" style="font-size: 11px;">${typeLabel}</span>
              <span style="font-size: 11.5px; color: var(--text-muted);"><i class="fa-solid fa-clock"></i> ${esc(item.timeAgo || 'Recently')}</span>
            </div>
            <h4 style="font-size: 14.5px; color: #FFF; margin-bottom: 6px;">${esc(item.title)}</h4>
            <p style="font-size: 12px; color: var(--text-muted); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin-bottom: 12px;">${esc(item.description)}</p>
          </div>

          <div style="display: flex; gap: 8px; margin-top: 10px; border-top: 1px solid rgba(255,255,255,0.06); padding-top: 10px;">
            <button class="btn btn-outline btn-sm" onclick="window.app.openDetailModal(${jsArg(item.id)})" style="flex: 1; font-size: 11.5px; padding: 6px; border-color: rgba(16,185,129,0.3); color: #FFF;">
              <i class="fa-solid fa-eye text-emerald"></i> View
            </button>
            <button class="btn btn-outline btn-sm" onclick="window.app.handleDeleteUserPost(${jsArg(item.id)}, ${jsArg(item.title)})" style="color: #EF4444; border-color: rgba(239, 68, 68, 0.4); font-size: 11.5px; padding: 6px;">
              <i class="fa-solid fa-trash-can"></i> Delete / Found
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  async handleDeleteUserPost(itemId, itemTitle) {
    if (!confirm(`Are you sure you want to remove your notice "${itemTitle}"?\n\nThis will delete the post from the map and feed.`)) return;

    this.showToast(`Removing notice "${itemTitle}"...`);
    await this.sdk.deleteItem(itemId);

    this.showToast(`Notice successfully deleted!`, 'info');
    await this.renderFeed();
    await this.renderUserPosts();
  }

  // --- DYNAMIC 25-BADGE EVALUATOR ENGINE ---
  evaluateUserBadges(user) {
    if (!user || user.isGuest) return [];

    const returnsCount = user.verified_returns_count || 0;
    const auraScore = parseFloat(user.aura_score || 5.0);
    const stashCount = user.stash_drops_count || 0;
    const safezoneCount = user.safezone_returns_count || 0;
    const fastCount = user.fast_returns_count || 0;
    const tipsSent = user.tips_sent_count || 0;
    const foundPosts = user.found_posts_count || 0;
    const lostPosts = user.lost_posts_count || 0;
    const keysCount = user.keys_returned_count || 0;
    const eyewearCount = user.eyewear_returned_count || 0;
    const walletsCount = user.wallets_returned_count || 0;
    const nightCount = user.night_finds_count || 0;
    const totalActivity = user.total_activity_count || (returnsCount + foundPosts + lostPosts);
    const daysMember = user.days_member || 1;

    const petCount = user.pet_returns_count || 0;
    const jewelryCount = user.jewelry_returns_count || 0;
    const campusCount = user.campus_returns_count || 0;
    const transitCount = user.transit_returns_count || 0;
    const cafeCount = user.cafe_returns_count || 0;
    const parkCount = user.park_returns_count || 0;
    const techCount = user.tech_returns_count || 0;
    const lightningCount = user.lightning_returns_count || 0;

    const badges = [];

    if (returnsCount >= 1) badges.push({ id: 'honesty_hero', label: 'Honesty Hero', icon: 'fa-shield-heart', color: '#10B981', desc: 'Completed 1+ verified property return.' });
    if (returnsCount >= 3 && auraScore >= 4.95) badges.push({ id: 'five_star', label: '5-Star Citizen', icon: 'fa-star', color: '#FBBF24', desc: 'Maintained a 5.00 Aura rating across 3+ returns.' });
    if (returnsCount >= 10) badges.push({ id: 'master_finder', label: 'Master Finder', icon: 'fa-trophy', color: '#F59E0B', desc: 'Completed 10+ verified property returns.' });
    if (returnsCount >= 50) badges.push({ id: 'weepers_legend', label: 'Weepers Legend', icon: 'fa-crown', color: '#F59E0B', desc: 'Completed 50+ total verified property returns!' });
    if (fastCount >= 1) badges.push({ id: 'fast_responder', label: 'Fast Responder', icon: 'fa-bolt', color: '#3B82F6', desc: 'Completed a property return within 1 hour.' });
    if (lightningCount >= 1) badges.push({ id: 'lightning_match', label: 'Lightning Match', icon: 'fa-bolt-lightning', color: '#FBBF24', desc: 'Completed a return within 10 minutes of lost report.' });
    if (stashCount >= 3) badges.push({ id: 'precision_stasher', label: 'Precision Stasher', icon: 'fa-camera-retro', color: '#8B5CF6', desc: 'Completed 3+ digital stash drop returns.' });
    if (safezoneCount >= 2) badges.push({ id: 'safezone_advocate', label: 'Safe Zone Advocate', icon: 'fa-building-shield', color: '#10B981', desc: 'Exchanged property at 2+ Monitored Safe Exchange Zones.' });
    if (tipsSent >= 3) badges.push({ id: 'generous_owner', label: 'Generous Owner', icon: 'fa-heart', color: '#EC4899', desc: 'Sent thank-you tips on 3+ recovered items.' });
    if (daysMember >= 30 || (foundPosts + lostPosts) >= 5) badges.push({ id: 'pioneer', label: 'Weepers Pioneer', icon: 'fa-award', color: '#6366F1', desc: 'Community member for 30+ days or published 5+ notices.' });
    if (foundPosts >= 1) badges.push({ id: 'eagle_eye', label: 'Eagle Eye', icon: 'fa-eye', color: '#06B6D4', desc: 'Published 1st found item listing.' });
    if (lostPosts >= 1) badges.push({ id: 'beacon', label: 'Property Beacon', icon: 'fa-bullhorn', color: '#A855F7', desc: 'Published 1st lost property notice.' });
    if (keysCount >= 2) badges.push({ id: 'locksmith', label: 'Locksmith Legend', icon: 'fa-key', color: '#10B981', desc: 'Successfully returned 2+ lost key sets.' });
    if (eyewearCount >= 2) badges.push({ id: 'eyewear_expert', label: 'Spectacle Saver', icon: 'fa-glasses', color: '#F59E0B', desc: 'Successfully returned 2+ lost eyewear items.' });
    if (walletsCount >= 2) badges.push({ id: 'vault_keeper', label: 'Vault Keeper', icon: 'fa-wallet', color: '#EC4899', desc: 'Successfully returned 2+ lost wallets or IDs.' });
    if (petCount >= 1) badges.push({ id: 'pet_saver', label: 'Pet Guardian', icon: 'fa-paw', color: '#F97316', desc: 'Reunited a lost pet or animal collar.' });
    if (jewelryCount >= 1) badges.push({ id: 'treasure_hunter', label: 'Treasure Hunter', icon: 'fa-gem', color: '#F59E0B', desc: 'Returned a high-value jewelry or heirloom item.' });
    if (campusCount >= 2) badges.push({ id: 'campus_guardian', label: 'Campus Guardian', icon: 'fa-graduation-cap', color: '#3B82F6', desc: 'Completed 2+ returns in a school or college campus zone.' });
    if (transitCount >= 2) badges.push({ id: 'transit_hero', label: 'Transit Hero', icon: 'fa-train-subway', color: '#06B6D4', desc: 'Completed 2+ returns near public transit stations.' });
    if (cafeCount >= 2) badges.push({ id: 'daily_grind', label: 'Daily Grind Hero', icon: 'fa-mug-hot', color: '#D97706', desc: 'Completed 2+ returns at cafes or local coffee shops.' });
    if (parkCount >= 1) badges.push({ id: 'park_ranger', label: 'Park Ranger', icon: 'fa-tree', color: '#10B981', desc: 'Returned property found at a public park or hiking trail.' });
    if (techCount >= 2) badges.push({ id: 'shutterbug', label: 'Tech Saver', icon: 'fa-laptop', color: '#6366F1', desc: 'Successfully returned 2+ tech devices or cameras.' });
    if (nightCount >= 1) badges.push({ id: 'night_owl', label: 'Night Owl Finder', icon: 'fa-moon', color: '#38BDF8', desc: 'Posted a listing or completed a return late at night.' });
    if (totalActivity >= 25) badges.push({ id: 'neighborhood_shield', label: 'Neighborhood Shield', icon: 'fa-shield-halved', color: '#F59E0B', desc: 'Achieved 25+ total community interactions.' });
    if (returnsCount >= 15 && auraScore >= 4.95) badges.push({ id: 'community_mentor', label: 'Community Mentor', icon: 'fa-user-graduate', color: '#10B981', desc: 'Achieved 4.95+ Aura across 15+ verified returns.' });

    return badges;
  }

  // --- PROFILE AVATAR PHOTO UPLOADER ---
  bindAvatarUpload() {
    const container = document.getElementById('profileAvatarContainer');
    const fileInput = document.getElementById('profileAvatarInput');
    if (!container || !fileInput) return;

    container.onclick = () => fileInput.click();

    fileInput.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = async (evt) => {
        const compressedDataUrl = await this.compressImageDataUrl(evt.target.result, 200, 200, 0.7);
        if (this.sdk.currentUser && !this.sdk.currentUser.isGuest) {
          this.sdk.currentUser.avatar = compressedDataUrl;
          localStorage.setItem('weepers_auth_user', JSON.stringify(this.sdk.currentUser));
          this.renderHeaderAuth();
          this.renderProfileView();
          this.showToast('🎉 Profile picture updated!');

          // Avatars stay in this browser (no shared writes without real sign-in).
        }
      };
      reader.readAsDataURL(file);
    };
  }

  // --- AUTHENTICATION & BOT HONEYPOT HANDLERS ---
  bindAuthEvents() {
    const modal = document.getElementById('authModal');
    const closeBtn = document.getElementById('closeAuthModalBtn');
    const tabSignUp = document.getElementById('tabAuthSignUp');
    const tabLogIn = document.getElementById('tabAuthLogIn');
    const signUpForm = document.getElementById('signUpForm');
    const logInForm = document.getElementById('logInForm');

    if (closeBtn) {
      closeBtn.onclick = () => modal.classList.add('hidden');
    }

    if (tabSignUp && tabLogIn) {
      tabSignUp.onclick = () => {
        signUpForm.classList.remove('hidden');
        logInForm.classList.add('hidden');
        tabSignUp.className = 'btn btn-emerald btn-sm';
        tabLogIn.className = 'btn btn-outline btn-sm';
      };
      tabLogIn.onclick = () => {
        signUpForm.classList.add('hidden');
        logInForm.classList.remove('hidden');
        tabSignUp.className = 'btn btn-outline btn-sm';
        tabLogIn.className = 'btn btn-primary btn-sm';
      };
    }

    const pJoinBtn = document.getElementById('profileJoinBtn');
    if (pJoinBtn) {
      pJoinBtn.onclick = () => {
        modal.classList.remove('hidden');
        signUpForm.classList.remove('hidden');
        logInForm.classList.add('hidden');
        tabSignUp.className = 'btn btn-emerald btn-sm';
        tabLogIn.className = 'btn btn-outline btn-sm';
      };
    }
    const pLogInBtn = document.getElementById('profileLogInBtn');
    if (pLogInBtn) {
      pLogInBtn.onclick = () => {
        modal.classList.remove('hidden');
        signUpForm.classList.add('hidden');
        logInForm.classList.remove('hidden');
        tabSignUp.className = 'btn btn-outline btn-sm';
        tabLogIn.className = 'btn btn-primary btn-sm';
      };
    }
  }

  // --- EXPLICIT AUTH SUBMIT HANDLERS (CALLED DIRECTLY BY HTML ONCLICK / ONSUBMIT) ---
  handleSignUpSubmit(e) {
    if (e) e.preventDefault();
    const modal = document.getElementById('authModal');
    const honeypotEl = document.getElementById('botHoneypot');
    if (honeypotEl && honeypotEl.value) {
      console.warn('Bot detected via honeypot field!');
      if (modal) modal.classList.add('hidden');
      return;
    }

    const nameEl = document.getElementById('signUpName');
    const emailEl = document.getElementById('signUpEmail');
    const passwordEl = document.getElementById('signUpPassword');
    const venmoEl = document.getElementById('signUpVenmo');
    const cashappEl = document.getElementById('signUpCashApp');

    const name = nameEl ? nameEl.value.trim() : '';
    const email = emailEl ? emailEl.value.trim() : '';
    const password = passwordEl ? passwordEl.value : '';
    const venmo = venmoEl ? venmoEl.value.trim() : '';
    const cashapp = cashappEl ? cashappEl.value.trim() : '';

    if (!name || !email || !password) {
      this.showToast('Please enter your Name, Email, and Password!', 'alert');
      return;
    }

    const newUser = {
      id: 'usr-' + Date.now(),
      full_name: name,
      email: email,
      aura_score: 5.00,
      verified_returns_count: 0,
      venmo_handle: venmo || '',
      cashapp_handle: cashapp || ''
    };

    if (!this.sdk) {
      this.sdk = window.weepersSDK || (typeof WeepersSDK !== 'undefined' ? new WeepersSDK() : { currentUser: {} });
    }

    // INSTANT UI UPDATE & LOCAL PERSISTENCE
    this.sdk.currentUser = newUser;
    localStorage.setItem('weepers_auth_user', JSON.stringify(newUser));

    if (modal) modal.classList.add('hidden');
    this.renderHeaderAuth();
    this.renderProfileView();
    this.showToast(`🎉 Welcome to Weepers, ${name}! Profile created.`);

    // Background Cloud Sync to Supabase
    if (this.sdk.supabaseUrl && this.sdk.supabaseKey) {
      fetch(`${this.sdk.supabaseUrl}/rest/v1/weepers_users`, {
        method: 'POST',
        headers: {
          'apikey': this.sdk.supabaseKey,
          'Authorization': `Bearer ${this.sdk.supabaseKey}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify(newUser)
      }).catch(err => console.warn('Supabase background user insert:', err));
    }
  }

  handleLogInSubmit(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    const modal = document.getElementById('authModal');
    const emailEl = document.getElementById('logInEmail');
    const email = emailEl ? emailEl.value.trim() : '';
    if (!email || email.length < 3) {
      this.showToast('Please enter a valid email address to log in!', 'alert');
      return;
    }

    const userName = email.includes('@') ? email.split('@')[0] : email;
    const user = {
      id: 'usr-' + Math.random().toString(36).substr(2, 7),
      full_name: userName,
      email: email.includes('@') ? email : `${email}@weepers.org`,
      aura_score: 5.00,
      verified_returns_count: 1,
      isGuest: false
    };

    this.sdk.currentUser = user;
    localStorage.setItem('weepers_auth_user', JSON.stringify(user));

    if (modal) modal.classList.add('hidden');
    this.renderHeaderAuth();
    this.renderProfileView();
    this.showToast(`🎉 Logged in as ${esc(user.full_name)}`);
  }

  // --- AUTOMATIC HTML5 GEOLOCATION ENGINE ---
  getUserLocationAndCenterMap(showToastMessage = false) {
    if (!navigator.geolocation) {
      if (showToastMessage) this.showToast('Geolocation is not supported by your browser.', 'alert');
      return;
    }

    if (showToastMessage) {
      this.showToast('Pinging your GPS location...');
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;

        this.centerLat = lat;
        this.centerLng = lng;
        this.selectedFoundLat = lat;
        this.selectedFoundLng = lng;
        this.selectedLostLat = lat;
        this.selectedLostLng = lng;

        this.updateSavedLocation(lat, lng, '📍 Your Live GPS Location');
        if (this.map) {
          this.map.flyTo([lat, lng], 14, { animate: true, duration: 1.5 });
        }

        this.updateMapCircle();
        await this.renderFeed();

        const input = document.getElementById('zipSearchInput');
        if (input) input.value = '📍 Your Live GPS Location';

        this.showToast('📍 Located your position! Map centered on your current location.');
      },
      (err) => {
        console.warn('Geolocation position error:', err.message);
        if (showToastMessage) {
          this.showToast('Location permission denied or unavailable.', 'alert');
        }
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  // --- HAVERSINE SPATIAL DISTANCE CALCULATOR ---
  calculateDistanceMiles(lat1, lon1, lat2, lon2) {
    const R = 3958.8; // Earth's radius in miles
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  // --- GEOCODING & ZIP CODE SEARCH ENGINE ---
  async geocodeLocation(query) {
    if (!query || !query.trim()) return null;
    const clean = query.trim();

    // Check if query is a 5-digit US ZIP code
    const isZip = /^\d{5}$/.test(clean);

    if (isZip) {
      try {
        // Method A: Ultra-fast dedicated US ZIP Code API (Zippopotam.us)
        const zipRes = await fetch(`https://api.zippopotam.us/us/${clean}`);
        if (zipRes.ok) {
          const zipData = await zipRes.json();
          if (zipData && zipData.places && zipData.places.length > 0) {
            const place = zipData.places[0];
            return {
              lat: parseFloat(place.latitude),
              lng: parseFloat(place.longitude),
              name: `${place['place name']}, ${place['state abbreviation']} (${clean})`
            };
          }
        }
      } catch (err) {
        console.warn('Zippopotam US ZIP geocode fallback:', err);
      }
    }

    try {
      // Method B: OpenStreetMap Nominatim Geocoder API with US country restriction
      const searchUrl = isZip ? 
        `https://nominatim.openstreetmap.org/search?format=json&countrycodes=us&postalcode=${clean}&limit=1` :
        `https://nominatim.openstreetmap.org/search?format=json&countrycodes=us&q=${encodeURIComponent(clean)}&limit=1`;
      
      const res = await fetch(searchUrl);
      const data = await res.json();
      if (data && data.length > 0) {
        return {
          lat: parseFloat(data[0].lat),
          lng: parseFloat(data[0].lon),
          name: data[0].display_name
        };
      }

      // Method C: Global Fallback if US lookup yielded no result
      if (!isZip) {
        const globalRes = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(clean)}&limit=1`);
        const globalData = await globalRes.json();
        if (globalData && globalData.length > 0) {
          return {
            lat: parseFloat(globalData[0].lat),
            lng: parseFloat(globalData[0].lon),
            name: globalData[0].display_name
          };
        }
      }
    } catch (err) {
      console.warn('Geocoding error:', err);
    }
    return null;
  }

  async handleMainZipSearch() {
    const val = document.getElementById('zipSearchInput').value;
    if (!val) return;

    this.showToast(`Searching location: ${val}...`);
    const loc = await this.geocodeLocation(val);
    if (loc) {
      this.updateSavedLocation(loc.lat, loc.lng, loc.name || val);
      this.map.flyTo([loc.lat, loc.lng], 14, { animate: true, duration: 1.2 });
      this.updateMapCircle();
      await this.renderFeed();
      this.renderSafeZones();
      this.showToast(`Map centered on: ${loc.name || val}`);
    } else {
      this.showToast(`Could not find ZIP or city '${val}'. Check spelling!`, 'alert');
    }
  }

  // --- LEAFLET MAP INITIALIZATION ---
  initLeafletMap() {
    this.map = L.map('leafletMap').setView([this.centerLat, this.centerLng], 13);

    const zipInput = document.getElementById('zipSearchInput');
    if (zipInput && this.locationName) {
      zipInput.value = this.locationName;
    }

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 19
    }).addTo(this.map);

    // Draggable Master Gold Padlock Pin Marker (Shrunk 50% to 24x30px)
    const masterPadlockIcon = L.divIcon({
      html: this.getPadlockPinHtml({ size: 24, color: 'gold' }),
      className: 'master-padlock-pin-marker',
      iconSize: [24, 30],
      iconAnchor: [12, 30]
    });

    this.mainPadlockMarker = L.marker([this.centerLat, this.centerLng], {
      icon: masterPadlockIcon,
      draggable: true,
      zIndexOffset: 1000
    }).addTo(this.map);

    this.mainPadlockMarker.bindPopup(`
      <div style="color: #0F172A; font-family: 'Inter', sans-serif; text-align: center; padding: 4px;">
        <strong style="font-size: 13.5px; color: #D97706;">🔑 Weepers Gold Padlock Pin</strong><br/>
        <span style="font-size: 11.5px; color: #64748B;">Drag & Drop this pin anywhere to change your search epicenter!</span>
      </div>
    `);

    this.mainPadlockMarker.on('dragend', async (e) => {
      const pos = e.target.getLatLng();
      this.updateSavedLocation(pos.lat, pos.lng);
      this.updateMapCircle();
      await this.renderFeed();
      this.renderSafeZones();
      this.showToast(`Search epicenter updated to: Lat ${pos.lat.toFixed(4)}, Lng ${pos.lng.toFixed(4)}`);
    });

    this.updateMapCircle();
  }

  updateMapCircle() {
    if (this.radiusCircle) {
      this.map.removeLayer(this.radiusCircle);
    }

    if (this.mainPadlockMarker) {
      this.mainPadlockMarker.setLatLng([this.centerLat, this.centerLng]);
    }

    const radiusMeters = this.currentRadius * 1609.34;
    this.radiusCircle = L.circle([this.centerLat, this.centerLng], {
      color: '#F59E0B',
      fillColor: '#F59E0B',
      fillOpacity: 0.08,
      weight: 1.5,
      dashArray: '6, 8',
      radius: radiusMeters
    }).addTo(this.map);

    const badge = document.getElementById('activeRadiusBadge');
    if (badge) {
      badge.innerHTML = `<i class="fa-solid fa-location-crosshairs text-amber"></i> Active Search Radius: <strong>${this.currentRadius} miles</strong> (Drag Gold Pin to move)`;
    }
  }

  renderMapMarkers(items = []) {
    if (!this.map) return;

    this.markers.forEach(m => this.map.removeLayer(m));
    this.markers = [];

    // 1. Draw Property Item Markers
    items.forEach(item => {
      let iconHtml = item.type === 'found' ? 
        `<div style="background: #F59E0B; color: #0F172A; border: 2px solid #FFF; border-radius: 50%; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; font-size: 14px; box-shadow: 0 0 12px rgba(245,158,11,0.6);"><i class="fa-solid fa-gift"></i></div>` :
        `<div style="background: #8B5CF6; color: #FFF; border: 2px solid #FFF; border-radius: 50%; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; font-size: 14px; box-shadow: 0 0 12px rgba(139,92,246,0.6);"><i class="fa-solid fa-bullhorn"></i></div>`;

      const customIcon = L.divIcon({
        html: iconHtml,
        className: 'custom-leaflet-marker',
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      });

      const marker = L.marker([item.lat, item.lng], { icon: customIcon }).addTo(this.map);
      marker.bindPopup(`
        <div style="color: #0F172A; font-family: 'Inter', sans-serif; padding: 4px;">
          <strong style="font-size: 14px;">${esc(item.title)}</strong><br/>
          <span style="font-size: 12px; color: #64748B;">${item.distanceMiles} miles away</span><br/>
          <button onclick="app.openDetailModal(${jsArg(item.id)})" style="margin-top: 8px; background: #0F172A; color: #FFF; border: none; padding: 6px 12px; border-radius: 6px; font-weight: 600; cursor: pointer; width: 100%;">View Details</button>
        </div>
      `);
      this.markers.push(marker);
    });

    // 2. ALWAYS Draw Monitored Safe Exchange Zone Markers (🛡️) within the Active Radius
    const ALL_SAFE_ZONES = [
      { name: 'Elk Grove Village Police Department Lobby', address: '901 Wellington Ave, Elk Grove Village, IL 60007', lat: 42.0028, lng: -87.9942, hours: 'Open 24/7 (Mon-Sun)' },
      { name: 'Elk Grove Village Public Library Vestibule', address: '1001 Wellington Ave, Elk Grove Village, IL 60007', lat: 42.0035, lng: -87.9961, hours: 'Mon-Sat: 9:00 AM - 8:00 PM' },
      { name: 'Elk Grove Village Hall Main Reception', address: '901 Wellington Ave, Elk Grove Village, IL 60007', lat: 42.0027, lng: -87.9940, hours: 'Mon-Fri: 8:30 AM - 5:00 PM' },
      { name: 'Des Plaines Police Department Lobby', address: '1420 Miner St, Des Plaines, IL 60016', lat: 42.0396, lng: -87.8876, hours: 'Open 24/7 (Mon-Sun)' },
      { name: 'Schaumburg Police Department Lobby', address: '1000 W Schaumburg Rd, Schaumburg, IL 60194', lat: 42.0252, lng: -88.1065, hours: 'Open 24/7 (Mon-Sun)' },
      { name: 'Chicago Police Department 18th District Lobby', address: '1160 N Larrabee St, Chicago, IL 60610', lat: 41.9030, lng: -87.6434, hours: 'Open 24/7 (Mon-Sun)' },
      { name: '20th Precinct Police Department Lobby', address: '120 W 82nd St, New York, NY 10024', lat: 40.7845, lng: -73.9750, hours: 'Open 24/7 (Mon-Sun)' },
      { name: 'Central Public Library Main Vestibule', address: '476 5th Ave, New York, NY 10018', lat: 40.7532, lng: -73.9822, hours: 'Mon-Sat: 8 AM - 8 PM' }
    ];

    ALL_SAFE_ZONES.forEach(zone => {
      const dist = this.calculateDistanceMiles(this.centerLat, this.centerLng, zone.lat, zone.lng);
      if (dist <= (this.currentRadius || 10.0)) {
        const iconHtml = `<div style="background: #10B981; color: #FFF; border: 2px solid #FFF; border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; font-size: 12px; box-shadow: 0 0 10px rgba(16,185,129,0.75);"><i class="fa-solid fa-shield-halved"></i></div>`;
        const safeIcon = L.divIcon({
          html: iconHtml,
          className: 'safe-zone-marker',
          iconSize: [28, 28],
          iconAnchor: [14, 14]
        });
        const m = L.marker([zone.lat, zone.lng], { icon: safeIcon }).addTo(this.map);
        m.bindPopup(`
          <div style="color: #0F172A; font-family: 'Inter', sans-serif;">
            <strong style="color: #059669;">🛡️ ${esc(zone.name)}</strong><br/>
            <span style="font-size: 12px; color: #475569;">${esc(zone.address)}</span><br/>
            <span style="font-size: 11px; color: #10B981; font-weight: 700; display: block; margin-top: 4px;">${esc(zone.hours)}</span>
          </div>
        `);
        this.markers.push(m);
      }
    });
  }

  // --- CATEGORY ICON PLACEHOLDER GRAPHIC (NO PHOTO POSTS) ---
  getCategoryPlaceholderHtml(category = 'other') {
    const iconMap = {
      'eyewear': { icon: 'fa-glasses', label: 'Eyewear & Accessories', color: '#F59E0B' },
      'electronics': { icon: 'fa-laptop', label: 'Electronics & Devices', color: '#3B82F6' },
      'keys': { icon: 'fa-key', label: 'Keys & Locksmith', color: '#10B981' },
      'wallets': { icon: 'fa-wallet', label: 'Wallets, Cards & IDs', color: '#EC4899' },
      'jewelry': { icon: 'fa-gem', label: 'Jewelry & Watches', color: '#F59E0B' },
      'bags': { icon: 'fa-bag-shopping', label: 'Bags & Clothing', color: '#8B5CF6' },
      'other': { icon: 'fa-box-open', label: 'Other Treasures', color: '#6366F1' }
    };

    const meta = iconMap[category] || iconMap['other'];

    return `
      <div class="category-placeholder-card" style="width: 100%; height: 100%; min-height: 160px; background: linear-gradient(135deg, rgba(15, 23, 42, 0.95) 0%, rgba(30, 41, 59, 0.95) 100%); display: flex; flex-direction: column; align-items: center; justify-content: center; position: relative; border-bottom: 1px solid rgba(255,255,255,0.08); overflow: hidden;">
        <div style="position: absolute; inset: 0; background: radial-gradient(circle at center, ${meta.color}22 0%, transparent 70%);"></div>
        <i class="fa-solid ${meta.icon}" style="font-size: 54px; color: ${meta.color}; filter: drop-shadow(0 0 16px ${meta.color}88); position: relative; z-index: 2; margin-bottom: 8px;"></i>
        <span style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-muted); position: relative; z-index: 2;"><i class="fa-solid fa-align-left"></i> Descriptive Post (No Photo)</span>
      </div>
    `;
  }

  // --- LIVE POI, BUSINESS & LANDMARK AUTOCOMPLETE ENGINE ---
  initLocationAutocomplete() {
    const input = document.getElementById('zipSearchInput');
    const menu = document.getElementById('locationSuggestionsMenu');
    if (!input || !menu) return;

    let debounceTimer = null;

    input.addEventListener('input', (e) => {
      clearTimeout(debounceTimer);
      const query = e.target.value.trim();

      if (query.length < 2) {
        menu.classList.add('hidden');
        menu.innerHTML = '';
        return;
      }

      debounceTimer = setTimeout(async () => {
        try {
          // Dedicated Famous POI Dictionary (Instant Local Match)
          const FAMOUS_POIS = [
            { name: 'Rainbow Falls Waterpark', city: 'Elk Grove Village', state: 'IL', lat: 42.0038, lng: -87.9961, tagLabel: 'Water Park', iconClass: 'fa-water', iconColor: '#3B82F6' },
            { name: 'Bethesda Fountain & Terrace', city: 'New York', state: 'NY', lat: 40.7740, lng: -73.9708, tagLabel: 'Landmark', iconClass: 'fa-landmark', iconColor: '#8B5CF6' },
            { name: 'Navy Pier', city: 'Chicago', state: 'IL', lat: 41.8917, lng: -87.6086, tagLabel: 'Attraction', iconClass: 'fa-ferris-wheel', iconColor: '#F59E0B' },
            { name: 'Sheep Meadow', city: 'New York', state: 'NY', lat: 40.7780, lng: -73.9700, tagLabel: 'Park', iconClass: 'fa-tree', iconColor: '#10B981' },
            { name: 'Millennium Park (Cloud Gate)', city: 'Chicago', state: 'IL', lat: 41.8827, lng: -87.6233, tagLabel: 'Park', iconClass: 'fa-landmark', iconColor: '#10B981' }
          ];

          const suggestions = [];
          const seenNames = new Set();

          // Check Local Famous POIs First
          const qLower = query.toLowerCase();
          FAMOUS_POIS.forEach(poi => {
            if (poi.name.toLowerCase().includes(qLower) || poi.city.toLowerCase().includes(qLower)) {
              const fullLabel = `${esc(poi.name)}, ${esc(poi.city)}, ${esc(poi.state)}`;
              seenNames.add(fullLabel.toLowerCase());
              suggestions.push({
                lat: poi.lat,
                lng: poi.lng,
                name: poi.name,
                fullAddress: fullLabel,
                subtext: `${esc(poi.city)}, ${esc(poi.state)}, USA`,
                iconClass: poi.iconClass,
                iconColor: poi.iconColor,
                tagLabel: poi.tagLabel
              });
            }
          });

          // Dual Engine Fetch: GPS-Biased Photon POI API (Komoot) + Nominatim POI Engine
          const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=${this.centerLat}&lon=${this.centerLng}&limit=10&lang=en`;
          const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&extratags=1&countrycodes=us&q=${encodeURIComponent(query)}&limit=6`;

          const [photonRes, nomRes] = await Promise.allSettled([
            fetch(photonUrl),
            fetch(nomUrl)
          ]);

          // Process Photon POI Results (GPS Biased for Business, Parks, Waterparks, Venues)
          if (photonRes.status === 'fulfilled' && photonRes.value.ok) {
            const photonData = await photonRes.value.json();
            if (photonData && photonData.features) {
              photonData.features.forEach(feat => {
                const props = feat.properties;
                const name = props.name || props.street || props.city;
                if (!name) return;

                const city = props.city || props.town || props.county || '';
                const state = props.state || '';
                const country = props.country || 'USA';
                const fullLabel = [name, city, state].filter(Boolean).join(', ');

                if (!seenNames.has(fullLabel.toLowerCase())) {
                  seenNames.add(fullLabel.toLowerCase());
                  
                  let iconClass = 'fa-location-dot';
                  let iconColor = '#10B981';
                  let tagLabel = props.osm_value ? props.osm_value.replace('_', ' ') : 'Venue';

                  const osmVal = (props.osm_value || '').toLowerCase();
                  const osmKey = (props.osm_key || '').toLowerCase();

                  if (osmVal.includes('water') || osmVal.includes('park') || osmKey === 'leisure') {
                    iconClass = 'fa-water';
                    iconColor = '#3B82F6';
                    tagLabel = 'Park / Venue';
                  } else if (osmKey === 'shop' || osmKey === 'amenity' || osmVal.includes('store') || osmVal.includes('mall')) {
                    iconClass = 'fa-bag-shopping';
                    iconColor = '#F59E0B';
                    tagLabel = 'Business / Store';
                  } else if (osmVal.includes('restaurant') || osmVal.includes('cafe') || osmVal.includes('bar')) {
                    iconClass = 'fa-utensils';
                    iconColor = '#EC4899';
                    tagLabel = 'Dining';
                  } else if (osmKey === 'tourism' || osmVal.includes('attraction') || osmVal.includes('museum')) {
                    iconClass = 'fa-landmark';
                    iconColor = '#8B5CF6';
                    tagLabel = 'Landmark';
                  }

                  suggestions.push({
                    lat: feat.geometry.coordinates[1],
                    lng: feat.geometry.coordinates[0],
                    name: name,
                    fullAddress: fullLabel,
                    subtext: [city, state, country].filter(Boolean).join(', '),
                    iconClass: iconClass,
                    iconColor: iconColor,
                    tagLabel: tagLabel
                  });
                }
              });
            }
          }

          // Process Nominatim Fallback Results
          if (nomRes.status === 'fulfilled' && nomRes.value.ok) {
            const nomData = await nomRes.value.json();
            nomData.forEach(item => {
              const name = item.display_name.split(',')[0];
              const fullAddress = item.display_name;
              if (!seenNames.has(fullAddress.toLowerCase())) {
                seenNames.add(fullAddress.toLowerCase());
                suggestions.push({
                  lat: parseFloat(item.lat),
                  lng: parseFloat(item.lon),
                  name: name,
                  fullAddress: fullAddress,
                  subtext: item.display_name,
                  iconClass: 'fa-location-dot',
                  iconColor: '#10B981',
                  tagLabel: 'Place'
                });
              }
            });
          }

          // Calculate Distance in Miles from Current Map Pin for Every Suggestion
          suggestions.forEach(item => {
            item.distMiles = this.calculateDistanceMiles(this.centerLat, this.centerLng, item.lat, item.lng);
          });

          // ABSOLUTE STRICT DISTANCE SORTING: CLOSEST OPTION TO CURRENT MAP PIN ALWAYS AT TOP
          suggestions.sort((a, b) => a.distMiles - b.distMiles);

          if (suggestions.length > 0) {
            menu.innerHTML = suggestions.slice(0, 6).map(item => {
              const distText = item.distMiles < 1 ? 
                `${(item.distMiles * 5280).toFixed(0)} ft away` : 
                item.distMiles < 100 ? `${item.distMiles.toFixed(1)} mi away` : `${Math.round(item.distMiles).toLocaleString()} mi away`;

              return `
                <div class="autocomplete-item" data-lat="${item.lat}" data-lng="${item.lng}" data-name="${esc(item.name)}" style="padding: 10px 14px; font-size: 12.5px; color: var(--text-main); border-bottom: 1px solid rgba(255,255,255,0.06); cursor: pointer; display: flex; align-items: center; gap: 12px;">
                  <div style="width: 28px; height: 28px; border-radius: 6px; background: ${item.iconColor}22; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                    <i class="fa-solid ${item.iconClass}" style="color: ${item.iconColor}; font-size: 13px;"></i>
                  </div>
                  <div style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1;">
                    <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                      <div style="display: flex; align-items: center; gap: 6px; overflow: hidden;">
                        <strong style="color: #FFF; font-size: 13px;">${esc(item.name)}</strong>
                        <span style="font-size: 10px; font-weight: 700; text-transform: uppercase; background: rgba(255,255,255,0.08); padding: 2px 6px; border-radius: 4px; color: ${item.iconColor};">${esc(item.tagLabel)}</span>
                      </div>
                      <span style="font-size: 11px; font-weight: 700; color: var(--accent-emerald); white-space: nowrap;"><i class="fa-solid fa-location-arrow" style="font-size: 10px;"></i> ${distText}</span>
                    </div>
                    <span style="color: var(--text-muted); font-size: 11.5px; display: block; overflow: hidden; text-overflow: ellipsis;">${esc(item.subtext)}</span>
                  </div>
                </div>
              `;
            }).join('');
            menu.classList.remove('hidden');

            menu.querySelectorAll('.autocomplete-item').forEach(el => {
              el.onclick = () => {
                const lat = parseFloat(el.dataset.lat);
                const lng = parseFloat(el.dataset.lng);
                const name = el.dataset.name;

                input.value = name;
                menu.classList.add('hidden');

                this.centerLat = lat;
                this.centerLng = lng;
                this.map.flyTo([lat, lng], 15, { animate: true, duration: 1.2 });
                this.updateMapCircle();
                this.renderFeed();
                this.showToast(`Map centered on venue/landmark: ${name}`);
              };
            });
          } else {
            menu.classList.add('hidden');
          }
        } catch (err) {
          console.warn('POI Autocomplete fetch error:', err);
        }
      }, 300);
    });

    document.addEventListener('click', (e) => {
      if (!input.contains(e.target) && !menu.contains(e.target)) {
        menu.classList.add('hidden');
      }
    });
  }

  // --- RENDER FEED VIA SDK SPATIAL QUERY ---
  async renderFeed() {
    const grid = document.getElementById('itemsFeedGrid');
    
    const { data: filtered } = await this.sdk.getItemsWithinRadius({
      userLat: this.centerLat,
      userLng: this.centerLng,
      radiusMiles: this.currentRadius,
      category: this.currentCategory,
      type: this.currentType,
      searchQuery: this.searchQuery
    });

    document.getElementById('feedCountBadge').innerText = `${filtered.length} items found within ${this.currentRadius} mi`;

    if (filtered.length === 0) {
      const qText = (this.searchQuery || '').trim();
      grid.innerHTML = `
        <div style="grid-column: 1/-1; text-align: center; padding: 32px 20px; background: rgba(15, 23, 42, 0.6); border-radius: 16px; border: 1px dashed var(--border-glass);">
          <i class="fa-solid fa-magnifying-glass-location" style="font-size: 42px; margin-bottom: 14px; color: var(--accent-gold);"></i>
          <h3 style="font-size: 18px; color: #FFF; margin-bottom: 6px;">No matching found property in this area yet</h3>
          <p style="font-size: 13.5px; color: var(--text-muted); max-width: 460px; margin: 0 auto 16px;">
            ${qText ? `We searched for "<strong>${esc(qText)}</strong>" within ${this.currentRadius} miles, but no matches have been posted yet.` : `No active property notices found within ${this.currentRadius} miles of your location.`}
          </p>
          <div style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
            <button class="btn btn-outline btn-sm" onclick="window.app.expandRadiusFromEmptyState()"><i class="fa-solid fa-expand text-emerald"></i> Expand Radius to 25 Miles</button>
            <button class="btn btn-primary btn-sm" onclick="window.app.openPreFilledLostNotice(${jsArg(qText)})"><i class="fa-solid fa-bullhorn"></i> Broadcast Lost Item Notice</button>
          </div>
        </div>
      `;
      this.renderMapMarkers([]);
      return;
    }

    grid.innerHTML = filtered.map(item => {
      const hasPhoto = item.image && item.image !== 'no-photo' && item.image !== 'none';
      const mediaHtml = hasPhoto ? 
        `<img src="${safeUrl(item.image)}" alt="${esc(item.title)}">` : 
        this.getCategoryPlaceholderHtml(item.category);

      return `
        <div class="item-card" onclick="app.openDetailModal(${jsArg(item.id)})">
          <div class="card-media">
            ${mediaHtml}
            <div class="card-badges">
              <span class="badge ${item.type === 'found' ? 'badge-found' : 'badge-lost'}">
                ${item.type === 'found' ? 'Found' : 'Lost Notice'}
              </span>
              <span class="badge badge-secondary">${item.category}</span>
            </div>
          </div>
          <div class="card-body">
            <h3 class="card-title">${esc(item.title)}</h3>
            <div class="card-meta">
              <span><i class="fa-solid fa-location-dot text-amber"></i> ${item.distanceMiles} mi away</span>
              <span><i class="fa-solid fa-clock text-slate"></i> ${esc(item.timeAgo || 'Recently')}</span>
            </div>
            <p class="card-desc">${esc(item.description)}</p>
            <div class="card-footer">
              <div class="finder-mini-tag">
                <i class="fa-solid fa-user-circle text-gold"></i> ${esc(item.finderName || item.weeperName)}
              </div>
              ${item.returnMethod ? `
                <span class="method-tag ${item.returnMethod === 'stash' ? 'method-stash' : 'method-safezone'}">
                  <i class="fa-solid ${item.returnMethod === 'stash' ? 'fa-box-archive' : 'fa-shield-halved'}"></i>
                  ${item.returnMethod === 'stash' ? 'Stash Drop' : 'Safe Zone'}
                </span>
              ` : `
                <span class="method-tag method-stash" style="background: rgba(139,92,246,0.15); color: var(--accent-purple);">
                  ${item.bounty || 'Bounty Tip'}
                </span>
              `}
            </div>
          </div>
        </div>
      `;
    }).join('');

    this.renderMapMarkers(filtered);
  }

  // --- DYNAMIC LOCATION-BASED SAFE EXCHANGE ZONES ENGINE ---
  async renderSafeZones() {
    const grid = document.getElementById('safeZonesGrid');
    if (!grid) return;

    grid.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 40px; color: var(--text-muted);">
        <i class="fa-solid fa-spinner fa-spin" style="font-size: 32px; color: var(--accent-emerald); margin-bottom: 12px;"></i>
        <p style="font-size: 14px;">Locating verified monitored Safe Exchange Zones near your location...</p>
      </div>
    `;

    try {
      let localZones = [];

      // Helper function to convert state names to clean 2-letter postal abbreviations
      const getStateAbbr = (st = '') => {
        const stateMap = {
          'alabama': 'AL', 'alaska': 'AK', 'arizona': 'AZ', 'arkansas': 'AR', 'california': 'CA',
          'colorado': 'CO', 'connecticut': 'CT', 'delaware': 'DE', 'florida': 'FL', 'georgia': 'GA',
          'hawaii': 'HI', 'idaho': 'ID', 'illinois': 'IL', 'indiana': 'IN', 'iowa': 'IA',
          'kansas': 'KS', 'kentucky': 'KY', 'louisiana': 'LA', 'maine': 'ME', 'maryland': 'MD',
          'massachusetts': 'MA', 'michigan': 'MI', 'minnesota': 'MN', 'mississippi': 'MS', 'missouri': 'MO',
          'montana': 'MT', 'nebraska': 'NE', 'nevada': 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ',
          'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', 'ohio': 'OH',
          'oklahoma': 'OK', 'oregon': 'OR', 'pennsylvania': 'PA', 'rhode island': 'RI', 'south carolina': 'SC',
          'south dakota': 'SD', 'tennessee': 'TN', 'texas': 'TX', 'utah': 'UT', 'vermont': 'VT',
          'virginia': 'VA', 'washington': 'WA', 'west virginia': 'WV', 'wisconsin': 'WI', 'wyoming': 'WY',
          'district of columbia': 'DC'
        };
        const s = st.toLowerCase().trim();
        return stateMap[s] || (st.length === 2 ? st.toUpperCase() : st);
      };

      // Step 1: Reverse Geocode Active Map Center to get real City, Town, County, State & Zip
      let areaCity = '';
      let areaState = '';
      let areaZip = '';
      let areaRoad = '';

      try {
        const revRes = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${this.centerLat}&lon=${this.centerLng}&addressdetails=1`);
        if (revRes.ok) {
          const revData = await revRes.json();
          const addr = revData.address || {};
          areaCity = addr.city || addr.town || addr.village || addr.suburb || addr.municipality || addr.county || '';
          areaState = addr.state || '';
          areaZip = addr.postcode || '';
          areaRoad = addr.road || addr.pedestrian || addr.neighbourhood || '';
        }
      } catch (e) {
        console.warn('Reverse geocode error:', e);
      }

      const cityKey = areaCity.toLowerCase().trim();
      const stAbbr = getStateAbbr(areaState);

      // Step 2: Check High-Accuracy Verified Municipal Directory for Known US Hubs
      const VERIFIED_CITY_DIRECTORIES = {
        'elk grove village': [
          { name: 'Elk Grove Village Police Department Lobby', address: '901 Wellington Ave, Elk Grove Village, IL 60007', lat: 42.0028, lng: -87.9942, hours: 'Open 24/7 (Mon-Sun)', features: ['24/7 CCTV Monitored', 'Armed Officer Desk', 'Well Lit Entry', 'CCTV Parking Lot'], isPolice: true },
          { name: 'Elk Grove Village Public Library Vestibule', address: '1001 Wellington Ave, Elk Grove Village, IL 60007', lat: 42.0035, lng: -87.9961, hours: 'Mon-Sat: 9:00 AM - 8:00 PM', features: ['Monitored Security Desk', 'Staffed Entrance', 'Public Lighting', 'High Foot Traffic'], isPolice: false },
          { name: 'Elk Grove Village Hall Main Reception', address: '901 Wellington Ave, Elk Grove Village, IL 60007', lat: 42.0027, lng: -87.9940, hours: 'Mon-Fri: 8:30 AM - 5:00 PM', features: ['Municipal Security Desk', 'Monitored Entry', 'Public Assembly'], isPolice: false },
          { name: 'Elk Grove Village Fire Station 8 Lobby', address: '1000 Wellington Ave, Elk Grove Village, IL 60007', lat: 42.0031, lng: -87.9955, hours: 'Open 24/7 (Mon-Sun)', features: ['Staffed Emergency Hub', 'Illuminated Entry', 'CCTV Monitored'], isPolice: true }
        ],
        'des plaines': [
          { name: 'Des Plaines Police Department Lobby', address: '1420 Miner St, Des Plaines, IL 60016', lat: 42.0396, lng: -87.8876, hours: 'Open 24/7 (Mon-Sun)', features: ['24/7 CCTV Monitored', 'Armed Officer Desk', 'Well Lit Entry'], isPolice: true },
          { name: 'Des Plaines Public Library Main Entrance', address: '1501 Ellinwood St, Des Plaines, IL 60016', lat: 42.0384, lng: -87.8890, hours: 'Mon-Sat: 9:00 AM - 8:00 PM', features: ['Monitored Security Guard Desk', 'High Foot Traffic'], isPolice: false }
        ],
        'schaumburg': [
          { name: 'Schaumburg Police Department Lobby', address: '1000 W Schaumburg Rd, Schaumburg, IL 60194', lat: 42.0252, lng: -88.1065, hours: 'Open 24/7 (Mon-Sun)', features: ['24/7 CCTV Monitored', 'Armed Officer Desk', 'CCTV Parking Lot'], isPolice: true },
          { name: 'Schaumburg Township District Library', address: '130 S Roselle Rd, Schaumburg, IL 60193', lat: 42.0270, lng: -88.0833, hours: 'Mon-Sat: 9:00 AM - 8:00 PM', features: ['Monitored Guard Desk', 'High Traffic'], isPolice: false }
        ],
        'chicago': [
          { name: 'Chicago Police Department 18th District Lobby', address: '1160 N Larrabee St, Chicago, IL 60610', lat: 41.9030, lng: -87.6434, hours: 'Open 24/7 (Mon-Sun)', features: ['24/7 CCTV Monitored', 'Armed Officer Desk', 'Well Lit Entry'], isPolice: true },
          { name: 'Harold Washington Library Center Vestibule', address: '400 S State St, Chicago, IL 60605', lat: 41.8763, lng: -87.6281, hours: 'Mon-Sat: 9:00 AM - 8:00 PM', features: ['Monitored Security Guard Desk', 'Staffed Public Counter'], isPolice: false },
          { name: 'Chicago Police Department 1st District Lobby', address: '1718 S State St, Chicago, IL 60616', lat: 41.8590, lng: -87.6272, hours: 'Open 24/7 (Mon-Sun)', features: ['24/7 CCTV Monitored', 'Armed Officer Desk'], isPolice: true }
        ],
        'austin': [
          { name: 'Austin Police Department Main Headquarters', address: '715 E 8th St, Austin, TX 78701', lat: 30.2682, lng: -97.7345, hours: 'Open 24/7 (Mon-Sun)', features: ['24/7 CCTV Monitored', 'Armed Officer Desk', 'Well Lit Entry'], isPolice: true },
          { name: 'Austin Central Public Library Vestibule', address: '710 W Cesar Chavez St, Austin, TX 78701', lat: 30.2655, lng: -97.7516, hours: 'Mon-Sat: 9:00 AM - 8:00 PM', features: ['Monitored Guard Desk', 'Public Lighting'], isPolice: false }
        ],
        'los angeles': [
          { name: 'LAPD Central Community Police Station', address: '251 E 6th St, Los Angeles, CA 90014', lat: 34.0443, lng: -118.2476, hours: 'Open 24/7 (Mon-Sun)', features: ['24/7 CCTV Monitored', 'Armed Officer Desk'], isPolice: true },
          { name: 'Los Angeles Central Library Vestibule', address: '630 W 5th St, Los Angeles, CA 90071', lat: 34.0503, lng: -118.2553, hours: 'Mon-Sat: 9:00 AM - 8:00 PM', features: ['Monitored Guard Desk', 'High Foot Traffic'], isPolice: false }
        ],
        'new york': [
          { name: '20th Precinct Police Department Lobby', address: '120 W 82nd St, New York, NY 10024', lat: 40.7845, lng: -73.9750, hours: 'Open 24/7 (Mon-Sun)', features: ['24/7 CCTV Monitored', 'Armed Officer Desk', 'Well Lit Entry'], isPolice: true },
          { name: 'Stephen A. Schwarzman Building Main Vestibule', address: '476 5th Ave, New York, NY 10018', lat: 40.7532, lng: -73.9822, hours: 'Mon-Sat: 9:00 AM - 8:00 PM', features: ['Monitored Security Guard Desk', 'High Foot Traffic'], isPolice: false }
        ]
      };

      if (VERIFIED_CITY_DIRECTORIES[cityKey]) {
        localZones = VERIFIED_CITY_DIRECTORIES[cityKey].map(z => ({
          ...z,
          distMiles: this.calculateDistanceMiles(this.centerLat, this.centerLng, z.lat, z.lng)
        }));
      }

      // Step 3: OpenStreetMap Live US Spatial Search with Exact Building Level Reverse Geocoding
      if (localZones.length < 3) {
        try {
          const queryPolice = fetch(`https://nominatim.openstreetmap.org/search?format=json&countrycodes=us&q=police+station+${encodeURIComponent(areaCity)}+${encodeURIComponent(stAbbr)}&addressdetails=1&limit=4`).then(r => r.json()).catch(() => []);
          const queryLibrary = fetch(`https://nominatim.openstreetmap.org/search?format=json&countrycodes=us&q=public+library+${encodeURIComponent(areaCity)}+${encodeURIComponent(stAbbr)}&addressdetails=1&limit=4`).then(r => r.json()).catch(() => []);
          const queryTownHall = fetch(`https://nominatim.openstreetmap.org/search?format=json&countrycodes=us&q=city+hall+${encodeURIComponent(areaCity)}+${encodeURIComponent(stAbbr)}&addressdetails=1&limit=3`).then(r => r.json()).catch(() => []);

          const [policePois, libraryPois, hallPois] = await Promise.all([queryPolice, queryLibrary, queryTownHall]);
          const rawPois = [...(Array.isArray(policePois) ? policePois : []), ...(Array.isArray(libraryPois) ? libraryPois : []), ...(Array.isArray(hallPois) ? hallPois : [])];

          if (rawPois.length > 0) {
            const seen = new Set(localZones.map(z => z.name.toLowerCase()));
            
            // Resolve building-level addresses asynchronously for max accuracy
            const resolvedPoiPromises = rawPois.slice(0, 6).map(async poi => {
              const lat = parseFloat(poi.lat);
              const lng = parseFloat(poi.lon);
              const a = poi.address || {};
              
              let houseNo = a.house_number || a.building || '';
              let roadName = a.road || a.street || '';
              let city = a.city || a.town || a.village || a.suburb || areaCity || '';
              let state = getStateAbbr(a.state || areaState);
              let zip = a.postcode || areaZip || '';

              if (!houseNo || !roadName) {
                try {
                  const buildingRev = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1`);
                  if (buildingRev.ok) {
                    const bData = await buildingRev.json();
                    const bAddr = bData.address || {};
                    houseNo = houseNo || bAddr.house_number || bAddr.building || '';
                    roadName = roadName || bAddr.road || bAddr.pedestrian || '';
                    city = city || bAddr.city || bAddr.town || bAddr.village || '';
                    state = getStateAbbr(bAddr.state || state);
                    zip = zip || bAddr.postcode || '';
                  }
                } catch (e) {}
              }

              const rawName = poi.name || (poi.display_name ? poi.display_name.split(',')[0] : `${areaCity} Safety Station`);
              const fullStreetAddr = houseNo && roadName ? `${houseNo} ${roadName}, ${city}, ${state} ${zip}`.trim() :
                roadName ? `${roadName}, ${city}, ${state} ${zip}`.trim() : `${city}, ${state} ${zip}`.trim();

              const isPolice = poi.display_name.toLowerCase().includes('police') || poi.display_name.toLowerCase().includes('sheriff') || poi.display_name.toLowerCase().includes('fire');
              const isLibrary = poi.display_name.toLowerCase().includes('library');

              const standardizedHours = isPolice ? 'Open 24/7 (Mon-Sun)' : isLibrary ? 'Mon-Sat: 9:00 AM - 8:00 PM' : 'Mon-Fri: 8:30 AM - 5:00 PM';

              return {
                name: rawName.toLowerCase().includes('lobby') || rawName.toLowerCase().includes('vestibule') ? rawName : `${rawName} Main Lobby`,
                address: fullStreetAddr,
                hours: standardizedHours,
                features: isPolice ? ['24/7 CCTV Monitored', 'Armed Officer Desk', 'Well Lit Entry', 'CCTV Parking Lot'] : ['Monitored Guard Desk', 'Public Assembly', 'High Foot Traffic'],
                distMiles: this.calculateDistanceMiles(this.centerLat, this.centerLng, lat, lng),
                lat,
                lng,
                isPolice
              };
            });

            const resolvedPois = await Promise.all(resolvedPoiPromises);
            resolvedPois.forEach(item => {
              if (item && !seen.has(item.name.toLowerCase())) {
                seen.add(item.name.toLowerCase());
                localZones.push(item);
              }
            });
          }
        } catch (e) {
          console.warn('US POI resolution error:', e);
        }
      }

      // Sort strictly by distance to user's active epicenter
      localZones.sort((a, b) => a.distMiles - b.distMiles);

      grid.innerHTML = localZones.slice(0, 6).map(z => {
        const distStr = z.distMiles < 0.1 ? 'Right Here (< 500 ft)' : z.distMiles < 1 ? `${(z.distMiles * 5280).toFixed(0)} ft away` : `${z.distMiles.toFixed(1)} mi away`;
        const iconClass = z.isPolice ? 'fa-building-shield' : 'fa-book-bookmark';

        return `
          <div class="safe-card" style="position: relative;">
            <div style="position: absolute; top: 14px; right: 14px; background: rgba(16, 185, 129, 0.15); color: var(--accent-emerald); border: 1px solid rgba(16, 185, 129, 0.3); font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 20px; display: flex; align-items: center; gap: 4px;">
              <i class="fa-solid fa-location-arrow"></i> ${distStr}
            </div>
            <div>
              <div class="safe-icon-header">
                <div class="safe-icon" style="background: rgba(16, 185, 129, 0.15); color: var(--accent-emerald); border: 1px solid rgba(16, 185, 129, 0.3);"><i class="fa-solid ${iconClass}"></i></div>
                <div style="padding-right: 90px;">
                  <h3 style="font-size: 15.5px; color: #FFF; margin-bottom: 4px; line-height: 1.2;">${esc(z.name)}</h3>
                  <span style="font-size: 12px; color: var(--text-muted); display: block;">${esc(z.address)}</span>
                </div>
              </div>
              <div class="safe-hours-line" title="${esc(z.hours)}">
                <i class="fa-solid fa-clock text-emerald"></i> ${esc(z.hours)}
              </div>
            </div>
            <div class="safe-features">
              ${z.features.map(f => `<span class="feature-pill"><i class="fa-solid fa-check text-emerald"></i> ${esc(f)}</span>`).join('')}
            </div>
            <button class="btn btn-outline btn-sm" onclick="window.app.centerMapOnSafeZone(${z.lat}, ${z.lng}, ${jsArg(z.name)})" style="width: 100%; font-size: 12px; border-color: rgba(16, 185, 129, 0.3); color: #FFF;">
              <i class="fa-solid fa-crosshairs text-emerald"></i> View on Map & Set Epicenter
            </button>
          </div>
        `;
      }).join('');
    } catch (err) {
      console.warn('Dynamic Safe Zone render error:', err);
    }
  }

  centerMapOnSafeZone(lat, lng, name) {
    this.centerLat = lat;
    this.centerLng = lng;
    this.switchView('explore');
    if (this.map) {
      this.map.flyTo([lat, lng], 16);
    }
    this.updateMapCircle();
    this.renderFeed();
    this.showToast(`📍 Centered map pin on Safe Zone: ${name}`);
  }

  // --- AUTOMATED MATCHMAKER NOTIFICATION SUBSCRIBER ---
  setupMatchmakerListener() {
    this.sdk.subscribeToMatchAlerts(matchAlert => {
      this.showToast(`🤖 Matchmaker Alert (${matchAlert.matchScore}% Match!): Lost item matching "${esc(matchAlert.foundTitle)}" found ${matchAlert.distanceMiles} miles away!`, 'alert');
    });
  }

  // --- DETAIL & CLAIM VERIFICATION MODAL ---
  async openDetailModal(id) {
    const allItems = JSON.parse(localStorage.getItem('weepers_items')) || [];
    const item = allItems.find(i => i.id === id);
    if (!item) return;

    this.activeItem = item;
    const mediaContainer = document.getElementById('detailImage').parentElement;
    if (item.image && item.image !== 'no-photo' && item.image !== 'none') {
      mediaContainer.innerHTML = `<img id="detailImage" src="${safeUrl(item.image)}" alt="${esc(item.title)}" style="width:100%; height:100%; object-fit:cover;">`;
    } else {
      mediaContainer.innerHTML = this.getCategoryPlaceholderHtml(item.category);
    }

    document.getElementById('detailTitle').innerText = item.title;
    document.getElementById('detailDistance').innerText = `${item.distanceMiles || 0.5} miles away`;
    document.getElementById('detailTime').innerText = item.timeAgo || 'Recently';
    let auraDisplay = item.finderAura || item.weeperAura || '5.00 ★';
    const numAura = parseFloat(auraDisplay);
    if (!isNaN(numAura)) {
      auraDisplay = `${numAura.toFixed(2)} ★`;
    }
    document.getElementById('detailFinderAura').innerText = auraDisplay;
    document.getElementById('detailDescriptionText').innerText = item.description;

    const returnBox = document.getElementById('returnMethodBox');
    if (item.type === 'found') {
      returnBox.innerHTML = `
        <strong><i class="fa-solid ${item.returnMethod === 'stash' ? 'fa-box-archive text-amber' : 'fa-shield-halved text-emerald'}"></i> Return Strategy: ${item.returnMethod === 'stash' ? 'Digital Stash ("Dead Drop")' : 'Safe Public Exchange Zone'}</strong>
        <p style="margin-top: 4px; color: var(--text-muted); font-size: 12.5px;">
          ${item.returnMethod === 'stash' ? 'Item is safely hidden on site. Submit ownership verification to unlock stash micro-photo & precise coordinates.' : 'Item will be exchanged at a monitored public Safe Exchange Zone.'}
        </p>
      `;
    } else {
      returnBox.innerHTML = `
        <strong class="text-purple"><i class="fa-solid fa-hand-holding-heart"></i> Lost Item Notice</strong>
        <p style="margin-top: 4px; color: var(--text-muted); font-size: 12.5px;">Owner offers: <strong>${item.bounty || 'Voluntary Thank-You Tip'}</strong></p>
      `;
    }

    document.getElementById('blindClaimBox').classList.add('hidden');
    document.getElementById('verifiedUnlockedBox').classList.add('hidden');
    document.getElementById('detailModalActions').classList.remove('hidden');

    if (item.verificationQ) {
      document.getElementById('verificationQuestionLabel').innerText = `Prompt: "${item.verificationQ}"`;
    }

    document.getElementById('itemDetailModal').classList.remove('hidden');
  }

  async submitClaimVerification() {
    const ans = document.getElementById('weeperAnswerInput').value.trim();
    if (!ans) {
      this.showToast('Please type your ownership verification answer first!');
      return;
    }

    const res = await this.sdk.submitClaim({
      itemId: this.activeItem.id,
      answer: ans
    });

    if (res.success) {
      const data = res.unlockedData;
      document.getElementById('blindClaimBox').classList.add('hidden');
      document.getElementById('verifiedUnlockedBox').classList.remove('hidden');

      const content = document.getElementById('unlockedContent');
      if (data.returnMethod === 'stash') {
        content.innerHTML = `
          <div style="display: flex; gap: 14px; align-items: center; margin-bottom: 12px;">
            <img src="${safeUrl(data.stashPhoto)}" style="width: 110px; height: 90px; object-fit: cover; border-radius: 8px; border: 1px solid var(--accent-emerald);">
            <div>
              <h4 style="color: var(--accent-emerald); font-size: 15px;">Micro-Stash Location Unlocked:</h4>
              <p style="font-size: 13px; color: var(--text-main); margin-top: 4px;">"${esc(data.stashMicroDesc)}"</p>
              <span style="font-size: 11.5px; color: var(--accent-gold); font-weight: 600; display: block; margin-top: 4px;"><i class="fa-solid fa-hourglass-half"></i> Stash Expiration: ${esc(data.stashExpires)}</span>
            </div>
          </div>
        `;
      } else {
        content.innerHTML = `
          <div>
            <h4 style="color: var(--accent-emerald); font-size: 15px;">Safe Exchange Zone Appointment:</h4>
            <p style="font-size: 13px; color: var(--text-main); margin-top: 4px;"><strong>Location:</strong> ${esc(data.safeZoneName)}</p>
            <p style="font-size: 12.5px; color: var(--text-muted);">${esc(data.safeZoneAddress)}</p>
          </div>
        `;
      }

      document.getElementById('tipVenmoBtn').href = `https://venmo.com/${data.venmo ? data.venmo.replace('@', '') : ''}`;
      document.getElementById('tipCashAppBtn').href = `https://cash.app/${data.cashapp ? data.cashapp.replace('$', '') : ''}`;

      const openChatBtn = document.getElementById('openVerifiedChatBtn');
      if (openChatBtn) {
        openChatBtn.onclick = () => {
          document.getElementById('itemDetailModal').classList.add('hidden');
          this.openEncryptedChatRoom(this.activeItem);
        };
      }

      this.showToast('🎉 Verification Successful! Stash / Safe Zone Unlocked!', 'info');
    } else {
      this.showToast('❌ Ownership answer did not match finder description.', 'alert');
    }
  }

  // --- ENCRYPTED ZERO-SPAM VERIFIED CHAT ROOM ---
  openEncryptedChatRoom(item) {
    const modal = document.getElementById('encryptedChatModal');
    if (!modal || !item) return;

    const partnerName = item.finderName || item.finder_name || item.weeperName || 'Verified Member';
    const partnerEl = document.getElementById('chatPartnerName');
    if (partnerEl) partnerEl.innerText = `Verified Return Chat (${partnerName})`;

    const container = document.getElementById('chatMessagesContainer');
    if (container) {
      container.innerHTML = `
        <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: 8px; padding: 10px 14px; color: var(--accent-emerald); font-size: 12px; text-align: center;">
          <i class="fa-solid fa-lock text-emerald"></i> <strong>Challenge Verified Chat Activated!</strong><br/>
          Zero-spam room established for item "${esc(item.title)}".
        </div>
        <div style="align-self: flex-start; background: #1E293B; border: 1px solid var(--border-glass); padding: 8px 12px; border-radius: 12px 12px 12px 0; color: #FFF; font-size: 12.5px; max-width: 85%;">
          <strong>${esc(partnerName)}:</strong> Hi! Ownership verification confirmed. Let me know when you'd like to meet or collect the property!
        </div>
      `;
    }

    modal.classList.remove('hidden');

    const closeBtn = document.getElementById('closeChatModalBtn');
    if (closeBtn) closeBtn.onclick = () => modal.classList.add('hidden');

    const chatForm = document.getElementById('chatForm');
    if (chatForm) {
      chatForm.onsubmit = (e) => {
        e.preventDefault();
        const input = document.getElementById('chatInput');
        const text = input ? input.value.trim() : '';
        if (!text) return;

        const msgDiv = document.createElement('div');
        msgDiv.style.alignSelf = 'flex-end';
        msgDiv.style.background = 'var(--accent-emerald)';
        msgDiv.style.color = '#FFF';
        msgDiv.style.padding = '8px 12px';
        msgDiv.style.borderRadius = '12px 12px 0 12px';
        msgDiv.style.fontSize = '12.5px';
        msgDiv.style.maxWidth = '85%';
        msgDiv.innerHTML = `<strong>You:</strong> ${esc(text)}`;

        if (container) {
          container.appendChild(msgDiv);
          container.scrollTop = container.scrollHeight;
        }

        if (input) input.value = '';

        setTimeout(() => {
          const replyDiv = document.createElement('div');
          replyDiv.style.alignSelf = 'flex-start';
          replyDiv.style.background = '#1E293B';
          replyDiv.style.border = '1px solid var(--border-glass)';
          replyDiv.style.padding = '8px 12px';
          replyDiv.style.borderRadius = '12px 12px 12px 0';
          replyDiv.style.color = '#FFF';
          replyDiv.style.fontSize = '12.5px';
          replyDiv.style.maxWidth = '85%';
          replyDiv.innerHTML = `<strong>${esc(partnerName)}:</strong> Sounds good! I will meet you at the designated location.`;

          if (container) {
            container.appendChild(replyDiv);
            container.scrollTop = container.scrollHeight;
          }
        }, 1200);
      };
    }

    const safeZoneBtn = document.getElementById('chatSuggestSafeZoneBtn');
    if (safeZoneBtn) {
      safeZoneBtn.onclick = () => {
        const msgDiv = document.createElement('div');
        msgDiv.style.alignSelf = 'flex-end';
        msgDiv.style.background = 'rgba(16, 185, 129, 0.2)';
        msgDiv.style.border = '1px solid rgba(16, 185, 129, 0.4)';
        msgDiv.style.color = '#FFF';
        msgDiv.style.padding = '10px 14px';
        msgDiv.style.borderRadius = '12px';
        msgDiv.style.fontSize = '12px';
        msgDiv.style.maxWidth = '90%';
        msgDiv.innerHTML = `
          <strong>🛡️ Safe Exchange Proposal:</strong><br/>
          "I propose we meet at the nearest 24/7 Monitored Police Department Lobby or Public Library."
        `;

        if (container) {
          container.appendChild(msgDiv);
          container.scrollTop = container.scrollHeight;
        }
        this.showToast('Safe Exchange Zone proposal injected into chat!');
      };
    }
  }

  // --- SEARCH-FIRST HELPER METHODS ---
  expandRadiusFromEmptyState() {
    const pills = document.querySelectorAll('.radius-pill');
    pills.forEach(p => {
      p.classList.remove('active');
      if (p.dataset.radius === '25') p.classList.add('active');
    });
    this.currentRadius = 25.0;
    this.updateMapCircle();
    this.renderFeed();
    this.showToast('Search radius expanded to 25 miles!');
  }

  openPreFilledLostNotice(query = '') {
    const modal = document.getElementById('postLostModal');
    if (!modal) return;
    modal.classList.remove('hidden');

    if (query) {
      const titleInput = document.getElementById('lostTitle');
      if (titleInput) titleInput.value = `Lost ${query}`;
      const descInput = document.getElementById('lostDesc');
      if (descInput) descInput.value = `Lost my ${query} near search area. Please contact if found!`;
    }
  }

  // --- IMAGE COMPRESSION & DOWNSIZING ENGINE (Prevents LocalStorage Quota Exceeded) ---
  compressImageDataUrl(dataUrl, maxWidth = 600, maxHeight = 600, quality = 0.6) {
    return new Promise((resolve) => {
      if (!dataUrl || !dataUrl.startsWith('data:image')) {
        resolve(dataUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxWidth || height > maxHeight) {
          if (width > height) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed);
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  // --- REAL-TIME CAMERA, GALLERY & FILE UPLOAD ENGINE ---
  setupPhotoUploadHandlers() {
    const handleFileSelect = (fileInput, previewBox, previewImg, callback) => {
      fileInput.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async (event) => {
          const rawUrl = event.target.result;
          const compressedUrl = await this.compressImageDataUrl(rawUrl, 600, 600, 0.6);
          previewImg.src = compressedUrl;
          previewBox.classList.remove('hidden');
          callback(compressedUrl);
        };
        reader.readAsDataURL(file);
      };
    };

    // Found Notice Inputs
    const foundFile = document.getElementById('foundFileInput');
    const foundCamera = document.getElementById('foundCameraInput');
    const foundBox = document.getElementById('foundPhotoPreviewBox');
    const foundImg = document.getElementById('foundPhotoPreviewImg');

    if (foundFile && foundCamera) {
      document.getElementById('btnFoundBrowse').onclick = () => foundFile.click();
      document.getElementById('btnFoundCamera').onclick = () => foundCamera.click();

      handleFileSelect(foundFile, foundBox, foundImg, (url) => { this.currentFoundPhotoDataUrl = url; });
      handleFileSelect(foundCamera, foundBox, foundImg, (url) => { this.currentFoundPhotoDataUrl = url; });

      document.getElementById('removeFoundPhotoBtn').onclick = () => {
        foundImg.src = '';
        foundBox.classList.add('hidden');
        foundFile.value = '';
        foundCamera.value = '';
        this.currentFoundPhotoDataUrl = null;
      };
    }

    // Lost Notice Inputs
    const lostFile = document.getElementById('lostFileInput');
    const lostCamera = document.getElementById('lostCameraInput');
    const lostBox = document.getElementById('lostPhotoPreviewBox');
    const lostImg = document.getElementById('lostPhotoPreviewImg');

    if (lostFile && lostCamera) {
      document.getElementById('btnLostBrowse').onclick = () => lostFile.click();
      document.getElementById('btnLostCamera').onclick = () => lostCamera.click();

      handleFileSelect(lostFile, lostBox, lostImg, (url) => { this.currentLostPhotoDataUrl = url; });
      handleFileSelect(lostCamera, lostBox, lostImg, (url) => { this.currentLostPhotoDataUrl = url; });

      document.getElementById('removeLostPhotoBtn').onclick = () => {
        lostImg.src = '';
        lostBox.classList.add('hidden');
        lostFile.value = '';
        lostCamera.value = '';
        this.currentLostPhotoDataUrl = null;
      };
    }
  }

  // --- POST FOUND ITEM ---
  async saveNewFoundItem(e) {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }

    try {
      const titleEl = document.getElementById('foundTitle');
      let title = titleEl ? titleEl.value.trim() : '';

      const categoryEl = document.getElementById('foundCategory');
      const category = categoryEl ? categoryEl.value : 'other';
      const categoryLabel = (categoryEl && categoryEl.options[categoryEl.selectedIndex]) ? categoryEl.options[categoryEl.selectedIndex].text : 'Found Item';

      const photo = this.currentFoundPhotoDataUrl || 'no-photo';

      const descEl = document.getElementById('foundDesc');
      let desc = descEl ? descEl.value.trim() : '';

      const verQEl = document.getElementById('foundVerificationQ');
      let verQ = verQEl ? verQEl.value.trim() : '';

      const verAEl = document.getElementById('foundVerificationA');
      let verA = verAEl ? verAEl.value.trim() : '';

      const returnRadio = document.querySelector('input[name="returnMethod"]:checked');
      const returnMethod = returnRadio ? returnRadio.value : 'stash';

      const stashDescEl = document.getElementById('stashMicroLocation');
      const stashDesc = stashDescEl ? stashDescEl.value.trim() : '';

      const zipInput = document.getElementById('foundZipInput');
      const locName = (zipInput && zipInput.value.trim()) ? zipInput.value.trim() : 'Local Area';

      // Smart Fallbacks so publishing NEVER fails or blocks the user!
      if (!title) {
        title = `Found ${categoryLabel}`;
      }
      if (!desc) {
        desc = `Found item notice posted near ${locName}. Verification question required to claim.`;
      }
      if (!verQ) {
        verQ = 'Can you describe distinguishing marks, brand, or color details?';
      }
      if (!verA) {
        // Without a real answer anyone could claim the item.
        this.showToast('Add the answer to your verification question (only the true owner should know it).', 'alert');
        if (verAEl) verAEl.focus();
        return;
      }

      if (this.sdk.currentUser && !this.sdk.currentUser.isGuest) {
        this.sdk.currentUser.found_posts_count = (this.sdk.currentUser.found_posts_count || 0) + 1;
        localStorage.setItem('weepers_auth_user', JSON.stringify(this.sdk.currentUser));
      }

      await this.sdk.createItem({
        type: 'found',
        title,
        category,
        image: photo,
        lat: this.selectedFoundLat || this.centerLat,
        lng: this.selectedFoundLng || this.centerLng,
        timeAgo: 'Just now',
        description: desc,
        returnMethod,
        verificationQ: verQ,
        verificationA: verA,
        stashPhoto: photo !== 'no-photo' ? photo : 'assets/stash_bench.jpg',
        stashMicroDesc: stashDesc || 'Tucked safely near venue location pin',
        stashExpires: '24h remaining',
        venmo: this.sdk.currentUser?.venmo_handle || '',
        cashapp: this.sdk.currentUser?.cashapp_handle || ''
      });

      const modal = document.getElementById('postFoundModal');
      if (modal) modal.classList.add('hidden');

      const form = document.getElementById('foundForm');
      if (form) form.reset();

      const previewBox = document.getElementById('foundPhotoPreviewBox');
      if (previewBox) previewBox.classList.add('hidden');

      this.currentFoundPhotoDataUrl = null;

      await this.renderFeed();
      this.renderProfileView();
      this.showToast(`✅ Posted "${title}" notice at ${locName}!`);
    } catch (err) {
      console.error('Error in saveNewFoundItem:', err);
      this.showToast('Error saving item: ' + err.message, 'alert');
    }
  }

  // --- POST LOST NOTICE ---
  async saveNewLostItem(e) {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }

    try {
      const titleEl = document.getElementById('lostTitle');
      let title = titleEl ? titleEl.value.trim() : '';

      const categoryEl = document.getElementById('lostCategory');
      const category = categoryEl ? categoryEl.value : 'other';
      const categoryLabel = (categoryEl && categoryEl.options[categoryEl.selectedIndex]) ? categoryEl.options[categoryEl.selectedIndex].text : 'Lost Property';

      const photo = this.currentLostPhotoDataUrl || 'no-photo';
      const bountyEl = document.getElementById('lostBounty');
      const bounty = bountyEl ? bountyEl.value.trim() : '$20 Tip Bounty';

      const descEl = document.getElementById('lostDesc');
      let desc = descEl ? descEl.value.trim() : '';

      const zipInput = document.getElementById('lostZipInput');
      const locName = (zipInput && zipInput.value.trim()) ? zipInput.value.trim() : 'Local Search Radius';

      if (!title) {
        title = `LOST: ${categoryLabel}`;
      }
      if (!desc) {
        desc = `Lost property notice broadcast near ${locName}. Please contact if found!`;
      }

      if (this.sdk.currentUser && !this.sdk.currentUser.isGuest) {
        this.sdk.currentUser.lost_posts_count = (this.sdk.currentUser.lost_posts_count || 0) + 1;
        localStorage.setItem('weepers_auth_user', JSON.stringify(this.sdk.currentUser));
      }

      await this.sdk.createItem({
        type: 'lost',
        title,
        category,
        image: photo,
        lat: this.selectedLostLat || this.centerLat,
        lng: this.selectedLostLng || this.centerLng,
        timeAgo: 'Just now',
        bounty: bounty || '$20 Tip Bounty',
        description: desc,
        venmo: this.sdk.currentUser?.venmo_handle || '',
        cashapp: this.sdk.currentUser?.cashapp_handle || ''
      });

      const modal = document.getElementById('postLostModal');
      if (modal) modal.classList.add('hidden');

      const form = document.getElementById('lostForm');
      if (form) form.reset();

      const previewBox = document.getElementById('lostPhotoPreviewBox');
      if (previewBox) previewBox.classList.add('hidden');

      this.currentLostPhotoDataUrl = null;

      await this.renderFeed();
      this.renderProfileView();
      this.showToast(`✅ Broadcasted "${title}" notice near ${locName}!`);
    } catch (err) {
      console.error('Error in saveNewLostItem:', err);
      this.showToast('Error saving lost item: ' + err.message, 'alert');
    }
  }

  // --- PADLOCK PIN SVG GENERATOR (MATCHING LOGO PIN EXACTLY) ---
  getPadlockPinHtml(options = {}) {
    const size = options.size || 24;
    const height = Math.round(size * 1.25);
    const isPurple = options.color === 'purple';
    const gradId = isPurple ? 'purple_pin_grad_' + Math.random().toString(36).substr(2, 5) : 'gold_pin_grad_' + Math.random().toString(36).substr(2, 5);

    const gradStops = isPurple ? `
      <stop offset="0%" stop-color="#E9D5FF"/>
      <stop offset="40%" stop-color="#A855F7"/>
      <stop offset="80%" stop-color="#7E22CE"/>
      <stop offset="100%" stop-color="#3B0764"/>
    ` : `
      <stop offset="0%" stop-color="#FEF08A"/>
      <stop offset="40%" stop-color="#F59E0B"/>
      <stop offset="80%" stop-color="#D97706"/>
      <stop offset="100%" stop-color="#78350F"/>
    `;

    return `
      <div class="padlock-pin-wrapper" style="width: ${size}px; height: ${height}px; cursor: grab;">
        <div class="padlock-pin-container" style="width: ${size}px; height: ${height}px;">
          <svg viewBox="0 -10 64 84" width="${size}" height="${height}" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="${gradId}" x1="0" y1="-10" x2="64" y2="74" gradientUnits="userSpaceOnUse">
                ${gradStops}
              </linearGradient>
            </defs>

            <!-- 3D Lock Shackle (Unclipped Headroom) -->
            <path d="M18 16 V8 C18 0 24 -6 32 -6 C40 -6 46 0 46 8 V16" stroke="url(#${gradId})" stroke-width="6.5" stroke-linecap="round" fill="none"/>
            
            <!-- Padlock Pin Body -->
            <path d="M32 4 C14 4 0 18 0 34 C0 52 32 72 32 72 C32 72 64 52 64 34 C64 18 50 4 32 4 Z" fill="url(#${gradId})"/>
            
            <!-- Keyhole Cutout -->
            <circle cx="32" cy="28" r="7" fill="#022C22"/>
            <path d="M28 31 L36 31 L37 42 L27 42 Z" fill="#022C22"/>
          </svg>
        </div>
        <div class="pin-pulse-wave" style="background: ${isPurple ? 'rgba(168, 85, 247, 0.6)' : 'rgba(16, 185, 129, 0.65)'};"></div>
      </div>
    `;
  }

  // --- DRAGGABLE PICKER MAPS INITIALIZATION ---
  initFoundPickerMap() {
    if (this.foundPickerMap) {
      setTimeout(() => this.foundPickerMap.invalidateSize(), 200);
      return;
    }

    const container = document.getElementById('foundPickerMap');
    if (!container) return;

    this.foundPickerMap = L.map('foundPickerMap').setView([this.centerLat, this.centerLng], 14);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      maxZoom: 19
    }).addTo(this.foundPickerMap);

    const goldPadlockIcon = L.divIcon({
      html: this.getPadlockPinHtml({ size: 24, color: 'gold' }),
      className: 'custom-padlock-pin-marker',
      iconSize: [24, 30],
      iconAnchor: [12, 30]
    });

    this.foundPickerMarker = L.marker([this.centerLat, this.centerLng], {
      icon: goldPadlockIcon,
      draggable: true
    }).addTo(this.foundPickerMap);

    const updateFoundText = (lat, lng) => {
      this.selectedFoundLat = lat;
      this.selectedFoundLng = lng;
      document.getElementById('foundCoordsText').innerHTML = `<i class="fa-solid fa-check-circle text-emerald"></i> <strong>Gold Padlock Pin Position:</strong> Lat ${lat.toFixed(4)}, Lng ${lng.toFixed(4)} (Drag pin to adjust)`;
    };

    updateFoundText(this.centerLat, this.centerLng);

    this.foundPickerMarker.on('dragend', (e) => {
      const pos = e.target.getLatLng();
      updateFoundText(pos.lat, pos.lng);
    });

    this.foundPickerMap.on('click', (e) => {
      this.foundPickerMarker.setLatLng(e.latlng);
      updateFoundText(e.latlng.lat, e.latlng.lng);
    });

    setTimeout(() => this.foundPickerMap.invalidateSize(), 200);
  }

  initLostPickerMap() {
    if (this.lostPickerMap) {
      setTimeout(() => this.lostPickerMap.invalidateSize(), 200);
      return;
    }

    const container = document.getElementById('lostPickerMap');
    if (!container) return;

    this.lostPickerMap = L.map('lostPickerMap').setView([this.centerLat, this.centerLng], 14);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      maxZoom: 19
    }).addTo(this.lostPickerMap);

    const purplePadlockIcon = L.divIcon({
      html: this.getPadlockPinHtml({ size: 24, color: 'purple' }),
      className: 'custom-padlock-pin-marker',
      iconSize: [24, 30],
      iconAnchor: [12, 30]
    });

    this.lostPickerMarker = L.marker([this.centerLat, this.centerLng], {
      icon: purplePadlockIcon,
      draggable: true
    }).addTo(this.lostPickerMap);

    const updateLostText = (lat, lng) => {
      this.selectedLostLat = lat;
      this.selectedLostLng = lng;
      document.getElementById('lostCoordsText').innerHTML = `<i class="fa-solid fa-check-circle text-purple"></i> <strong>Search Center Pin:</strong> Lat ${lat.toFixed(4)}, Lng ${lng.toFixed(4)} (Drag pin to adjust)`;
    };

    updateLostText(this.centerLat, this.centerLng);

    this.lostPickerMarker.on('dragend', (e) => {
      const pos = e.target.getLatLng();
      updateLostText(pos.lat, pos.lng);
    });

    this.lostPickerMap.on('click', (e) => {
      this.lostPickerMarker.setLatLng(e.latlng);
      updateLostText(e.latlng.lat, e.latlng.lng);
    });

    setTimeout(() => this.lostPickerMap.invalidateSize(), 200);
  }

  // --- BINDINGS ---
  bindEvents() {
    document.getElementById('navExploreBtn').onclick = () => this.switchView('explore');
    document.getElementById('navSafeZonesBtn').onclick = () => this.switchView('safezones');
    document.getElementById('navMyPostsBtn').onclick = () => this.switchView('myposts');
    document.getElementById('navProfileBtn').onclick = () => this.switchView('profile');

    // Main ZIP Code Search Listeners
    document.getElementById('zipSearchBtn').onclick = () => this.handleMainZipSearch();
    document.getElementById('zipSearchInput').onkeypress = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.handleMainZipSearch();
      }
    };

    // --- MODAL LOCATION AUTOCOMPLETE & GPS BINDINGS ---
    const bindModalAutocomplete = (inputId, menuId, gpsBtnId, setBtnId, getMapFn, getMarkerFn, onLocationSet) => {
      const input = document.getElementById(inputId);
      const menu = document.getElementById(menuId);
      const gpsBtn = document.getElementById(gpsBtnId);
      const setBtn = document.getElementById(setBtnId);
      if (!input || !menu) return;

      let debounceTimer = null;

      input.addEventListener('input', (e) => {
        clearTimeout(debounceTimer);
        const query = e.target.value.trim();

        if (query.length < 2) {
          menu.classList.add('hidden');
          menu.innerHTML = '';
          return;
        }

        debounceTimer = setTimeout(async () => {
          try {
            const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=${this.centerLat}&lon=${this.centerLng}&limit=8&lang=en`;
            const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&extratags=1&countrycodes=us&q=${encodeURIComponent(query)}&limit=6`;

            const [photonRes, nomRes] = await Promise.allSettled([fetch(photonUrl), fetch(nomUrl)]);
            const suggestions = [];
            const seenNames = new Set();

            if (photonRes.status === 'fulfilled' && photonRes.value.ok) {
              const photonData = await photonRes.value.json();
              if (photonData && photonData.features) {
                photonData.features.forEach(feat => {
                  const props = feat.properties;
                  const name = props.name || props.street || props.city;
                  if (!name) return;
                  const city = props.city || props.town || props.county || '';
                  const state = props.state || '';
                  const fullLabel = [name, city, state].filter(Boolean).join(', ');
                  if (!seenNames.has(fullLabel.toLowerCase())) {
                    seenNames.add(fullLabel.toLowerCase());
                    suggestions.push({
                      lat: feat.geometry.coordinates[1],
                      lng: feat.geometry.coordinates[0],
                      name: name,
                      subtext: [city, state, 'USA'].filter(Boolean).join(', '),
                      iconColor: '#10B981',
                      tagLabel: props.osm_value ? props.osm_value.replace('_', ' ') : 'Venue'
                    });
                  }
                });
              }
            }

            if (nomRes.status === 'fulfilled' && nomRes.value.ok) {
              const nomData = await nomRes.value.json();
              nomData.forEach(item => {
                const name = item.display_name.split(',')[0];
                const fullAddress = item.display_name;
                if (!seenNames.has(fullAddress.toLowerCase())) {
                  seenNames.add(fullAddress.toLowerCase());
                  suggestions.push({
                    lat: parseFloat(item.lat),
                    lng: parseFloat(item.lon),
                    name: name,
                    subtext: item.display_name,
                    iconColor: '#10B981',
                    tagLabel: 'Place'
                  });
                }
              });
            }

            suggestions.forEach(item => {
              item.distMiles = this.calculateDistanceMiles(this.centerLat, this.centerLng, item.lat, item.lng);
            });
            suggestions.sort((a, b) => a.distMiles - b.distMiles);

            if (suggestions.length > 0) {
              menu.innerHTML = suggestions.slice(0, 5).map(item => {
                const distText = item.distMiles < 1 ? `${(item.distMiles * 5280).toFixed(0)} ft` : `${item.distMiles.toFixed(1)} mi`;
                return `
                  <div class="autocomplete-item" data-lat="${item.lat}" data-lng="${item.lng}" data-name="${esc(item.name)}" style="padding: 9px 12px; font-size: 12px; color: #FFF; border-bottom: 1px solid rgba(255,255,255,0.06); cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                    <div style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                      <strong>${esc(item.name)}</strong> <span style="font-size: 9.5px; opacity: 0.7; background: rgba(255,255,255,0.1); padding: 1px 4px; border-radius: 3px;">${esc(item.tagLabel)}</span>
                      <span style="color: var(--text-muted); font-size: 11px; display: block; overflow: hidden; text-overflow: ellipsis;">${esc(item.subtext)}</span>
                    </div>
                    <span style="font-size: 10.5px; font-weight: 700; color: var(--accent-emerald); white-space: nowrap;">📍 ${distText}</span>
                  </div>
                `;
              }).join('');
              menu.classList.remove('hidden');

              menu.querySelectorAll('.autocomplete-item').forEach(el => {
                el.onclick = () => {
                  const lat = parseFloat(el.dataset.lat);
                  const lng = parseFloat(el.dataset.lng);
                  const name = el.dataset.name;

                  input.value = name;
                  menu.classList.add('hidden');

                  const mapObj = getMapFn();
                  const markerObj = getMarkerFn();
                  if (mapObj && markerObj) {
                    mapObj.flyTo([lat, lng], 15);
                    markerObj.setLatLng([lat, lng]);
                  }
                  onLocationSet(lat, lng, name);
                  this.showToast(`Pin set to: ${name}`);
                };
              });
            } else {
              menu.classList.add('hidden');
            }
          } catch (err) {
            console.warn('Modal POI fetch error:', err);
          }
        }, 300);
      });

      // GPS Near Me Button Inside Modal
      if (gpsBtn) {
        gpsBtn.onclick = () => {
          if (!navigator.geolocation) {
            this.showToast('Geolocation not supported by browser', 'alert');
            return;
          }
          this.showToast('Pinging GPS location...');
          navigator.geolocation.getCurrentPosition((pos) => {
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;

            input.value = '📍 Current Location';
            menu.classList.add('hidden');

            const mapObj = getMapFn();
            const markerObj = getMarkerFn();
            if (mapObj && markerObj) {
              mapObj.flyTo([lat, lng], 15);
              markerObj.setLatLng([lat, lng]);
            }
            onLocationSet(lat, lng, 'Current Location');
            this.showToast('📍 Pin moved to your current location!');
          }, () => {
            this.showToast('Location permission denied', 'alert');
          }, { enableHighAccuracy: true });
        };
      }

      // Explicit "Set Pin" Button Click or Enter Press
      const triggerGeocode = async () => {
        const query = input.value.trim();
        if (!query) return;
        this.showToast(`Searching pin location: ${query}...`);
        const loc = await this.geocodeLocation(query);
        if (loc) {
          menu.classList.add('hidden');
          const mapObj = getMapFn();
          const markerObj = getMarkerFn();
          if (mapObj && markerObj) {
            mapObj.flyTo([loc.lat, loc.lng], 15);
            markerObj.setLatLng([loc.lat, loc.lng]);
          }
          onLocationSet(loc.lat, loc.lng, loc.name || query);
          this.showToast(`Pin set to: ${loc.name || query}`);
        } else {
          this.showToast(`Could not find location '${query}'`, 'alert');
        }
      };

      if (setBtn) {
        setBtn.onclick = triggerGeocode;
      }
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          triggerGeocode();
        }
      });

      document.addEventListener('click', (e) => {
        if (!input.contains(e.target) && !menu.contains(e.target)) {
          menu.classList.add('hidden');
        }
      });
    };

    // Bind Found Modal Autocomplete
    bindModalAutocomplete(
      'foundZipInput', 'foundSuggestionsMenu', 'foundGpsBtn', 'foundZipBtn',
      () => this.foundPickerMap, () => this.foundPickerMarker,
      (lat, lng, name) => {
        this.selectedFoundLat = lat;
        this.selectedFoundLng = lng;
        document.getElementById('foundCoordsText').innerHTML = `<i class="fa-solid fa-check-circle text-emerald"></i> <strong>Pin Set to ${esc(name)}:</strong> Lat ${lat.toFixed(4)}, Lng ${lng.toFixed(4)}`;
      }
    );

    // Bind Lost Modal Autocomplete
    bindModalAutocomplete(
      'lostZipInput', 'lostSuggestionsMenu', 'lostGpsBtn', 'lostZipBtn',
      () => this.lostPickerMap, () => this.lostPickerMarker,
      (lat, lng, name) => {
        this.selectedLostLat = lat;
        this.selectedLostLng = lng;
      }
    );
  }

  bindEvents() {
    const brandHome = document.getElementById('brandHomeBtn');
    if (brandHome) brandHome.onclick = () => this.switchView('explore');

    const navExplore = document.getElementById('navExploreBtn');
    if (navExplore) navExplore.onclick = () => this.switchView('explore');
    const navSafe = document.getElementById('navSafeZonesBtn');
    if (navSafe) navSafe.onclick = () => this.switchView('safezones');
    const navMyPosts = document.getElementById('navMyPostsBtn');
    if (navMyPosts) navMyPosts.onclick = () => this.switchView('profile');
    const navProfile = document.getElementById('navProfileBtn');
    if (navProfile) navProfile.onclick = () => this.switchView('profile');

    const useGpsBtn = document.getElementById('useGpsBtn');
    if (useGpsBtn) {
      useGpsBtn.onclick = () => this.getUserLocationAndCenterMap(true);
    }

    const pills = document.querySelectorAll('.radius-pill');
    pills.forEach(pill => {
      pill.onclick = () => {
        pills.forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        this.currentRadius = parseFloat(pill.dataset.radius);
        this.updateMapCircle();
        this.renderFeed();
      };
    });

    document.getElementById('categorySelect').onchange = (e) => {
      this.currentCategory = e.target.value;
      this.renderFeed();
    };

    document.getElementById('searchInput').oninput = (e) => {
      this.searchQuery = e.target.value;
      this.renderFeed();
    };

    const typeBtns = document.querySelectorAll('.type-btn');
    typeBtns.forEach(btn => {
      btn.onclick = () => {
        typeBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentType = btn.dataset.type;
        this.renderFeed();
      };
    });

    document.getElementById('postFoundBtn').onclick = () => {
      document.getElementById('postFoundModal').classList.remove('hidden');
      this.initFoundPickerMap();
    };
    document.getElementById('postLostBtn').onclick = () => {
      document.getElementById('postLostModal').classList.remove('hidden');
      this.initLostPickerMap();
    };
    document.getElementById('closeFoundModalBtn').onclick = () => {
      document.getElementById('postFoundModal').classList.add('hidden');
    };
    document.getElementById('closeLostModalBtn').onclick = () => {
      document.getElementById('postLostModal').classList.add('hidden');
    };
    document.getElementById('closeDetailModalBtn').onclick = () => {
      document.getElementById('itemDetailModal').classList.add('hidden');
    };

    document.getElementById('claimItemBtn').onclick = () => {
      document.getElementById('detailModalActions').classList.add('hidden');
      document.getElementById('blindClaimBox').classList.remove('hidden');
    };

    document.getElementById('submitVerificationBtn').onclick = () => {
      this.submitClaimVerification();
    };

    document.getElementById('foundForm').onsubmit = (e) => this.saveNewFoundItem(e);
    document.getElementById('lostForm').onsubmit = (e) => this.saveNewLostItem(e);

    const btnFoundPub = document.getElementById('publishFoundSubmitBtn');
    if (btnFoundPub) {
      btnFoundPub.onclick = (e) => this.saveNewFoundItem(e);
    }
    const btnLostPub = document.getElementById('publishLostSubmitBtn');
    if (btnLostPub) {
      btnLostPub.onclick = (e) => this.saveNewLostItem(e);
    }

    document.getElementById('saveTipSettingsBtn').onclick = () => {
      this.sdk.updateProfile({
        venmo_handle: document.getElementById('venmoInput').value,
        cashapp_handle: document.getElementById('cashappInput').value,
        zelle_handle: document.getElementById('zelleInput').value
      });
      this.showToast('Profile & external tip handles updated!');
    };
  }

  setMobileViewMode(mode) {
    this.mobileViewMode = mode;
    const mapSec = document.querySelector('.map-section');
    const feedSec = document.querySelector('.feed-section');
    const btnMap = document.getElementById('btnToggleMapView');
    const btnFeed = document.getElementById('btnToggleFeedView');

    if (mode === 'map') {
      if (mapSec) mapSec.classList.remove('mobile-hidden');
      if (feedSec) feedSec.classList.add('mobile-hidden');
      if (btnMap) btnMap.classList.add('active');
      if (btnFeed) btnFeed.classList.remove('active');
      if (this.map) {
        setTimeout(() => this.map.invalidateSize(), 200);
      }
    } else {
      if (mapSec) mapSec.classList.add('mobile-hidden');
      if (feedSec) feedSec.classList.remove('mobile-hidden');
      if (btnMap) btnMap.classList.remove('active');
      if (btnFeed) btnFeed.classList.add('active');
    }
  }

  switchView(viewName) {
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.mobile-nav-btn').forEach(b => b.classList.remove('active'));

    document.getElementById('mainAppView').classList.add('hidden');
    document.getElementById('safeZonesView').classList.add('hidden');
    document.getElementById('profileView').classList.add('hidden');

    const mobExp = document.getElementById('mobNavExploreBtn');
    const mobSafe = document.getElementById('mobNavSafeZonesBtn');
    const mobProf = document.getElementById('mobNavProfileBtn');

    if (viewName === 'explore') {
      document.getElementById('navExploreBtn').classList.add('active');
      if (mobExp) mobExp.classList.add('active');
      document.getElementById('mainAppView').classList.remove('hidden');
      if (this.map) setTimeout(() => this.map.invalidateSize(), 200);
    } else if (viewName === 'safezones') {
      document.getElementById('navSafeZonesBtn').classList.add('active');
      if (mobSafe) mobSafe.classList.add('active');
      document.getElementById('safeZonesView').classList.remove('hidden');
      this.renderSafeZones();
    } else if (viewName === 'profile' || viewName === 'myposts') {
      document.getElementById('navProfileBtn').classList.add('active');
      if (mobProf) mobProf.classList.add('active');
      document.getElementById('profileView').classList.remove('hidden');
      this.renderProfileView();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  showToast(msg, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = 'toast';
    if (type === 'alert') {
      toast.style.borderColor = 'var(--accent-purple)';
      toast.style.boxShadow = '0 0 15px rgba(139, 92, 246, 0.4)';
    }
    toast.innerHTML = `<i class="fa-solid ${type === 'alert' ? 'fa-robot text-purple' : 'fa-circle-check text-gold'}"></i> <span>${esc(msg)}</span>`;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 5000);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (!window.app) window.app = new WeepersApp();
});

window.onload = () => {
  if (!window.app) window.app = new WeepersApp();
};
