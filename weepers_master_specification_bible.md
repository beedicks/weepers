# 🛡️ WEEPERS™ MASTER SYSTEM SPECIFICATION & PRODUCT BIBLE
**Version**: 3.0.0 (Comprehensive Master Product & Technical Specification)  
**Legal Notice**: Copyright © 2026 Weepers LLC. All Rights Reserved. **Weepers™**, *"Lost Something? Someone Found It."*™, and **Weepers Tails & Paws™** are registered trademarks of Weepers LLC. Two-Tier Blind Claim Verification Mechanic is Patent-Pending.  
**Target Audience**: Development Teams, Product Managers, & AI Code Generators (Codex, Claude, Grok, Gemini, ChatGPT).

---

## 1. 🎯 EXECUTIVE SUMMARY & CORE PHILOSOPHY

### 1.1 Mission Statement
Weepers™ is a community-driven property & pet recovery platform connecting finders of lost items and animals with their rightful owners through verified safe public exchange zones, digital stashes ("dead drops"), zero-fee community thank-you tipping, and live community sighting trails.

### 1.2 The Zero-Custody Principle
Weepers™ operates under a **Strict Zero-Custody Model**. The platform:
- **NEVER** takes physical possession, custody, warehousing, or transit control of any property or animal.
- **NEVER** acts as a bailee, shipping broker, or physical animal shelter.
- Connects finders, pet owners, and community walkers directly via digital coordinates, pre-screened public safe spots, sighting pins, or encrypted challenge-gated messaging.

### 1.3 Good Standing Aura Threshold ($\ge 3.00$ ★)
- **Default Aura Rating**: All new profiles start at **5.00 ★**.
- **Good Standing Threshold**: Any user with an active Aura Rating $\ge 3.00$ ★ is classified as a **Citizen in Good Standing** (buffering against delivery hiccups, minor miscommunications, or unfair downvotes).
- **Open Map Access**: Citizens in Good Standing enjoy full access to the **Open Community Map** and **Good Samaritan Walk Mode**, displaying ALL active Lost Notices (`📢`), Found Items (`🎁`), and Lost Pet Alerts (`🐾`) within their search radius.

---

## 2. 🛠️ CORE SYSTEM FUNCTIONALITY & CAPABILITIES ("THINGS TO DO")

### 2.1 🐾 Weepers Tails & Paws™ (Core Lost Pet Recovery Workflow)
- **Pet-Specific Categories**: Specialized classifications for Dogs, Cats, Birds, Microchipped Pets, and Farm/Exotic Animals.
- **Detailed Pet Profiles**: Fields for Breed, Primary/Secondary Colors, Markings, Collar/Tag details, Spayed/Neutered status, Medical/Dietary needs, and Temperament (*"Friendly / Responds to name"*, *"Fearful / Do Not Chase"*).
- **Microchip Blind Verification Shield**: Pet owners can store their animal's secret microchip ID number as a Blind Claim verification key to confirm ownership before releasing meeting coordinates.
- **Urgent Neighborhood Broadcast Pulse**: Publishing a Lost Pet notice triggers an urgent high-visibility pulsing beacon (`🐾`) on the local map within a 2-mile radius.
- **Community Sighting Pins**: Walkers who spot a loose pet can drop a 1-tap "Sighting Pin" (*"Spotted Golden Retriever running east near Oak Park at 3:15 PM"*) without taking physical custody, creating a real-time movement trail for the owner.
- **Shelter & Rescue Directory Integration**: Automatically cross-references municipal animal control, humane societies, and local shelter lost-and-found databases.

### 2.2 🗺️ Open Community Map & Good Samaritan Walk Mode
- **All-Item Spatial Population**: Displays ALL active Found Items (`🎁`), Lost Notices (`📢`), and Lost Pets (`🐾`) for logged-in profiles in Good Standing ($\ge 3.00$ ★).
- **Good Samaritan Walk Mode**: 1-tap filter for daily walkers to scan active lost notices and pets within a 1-mile walking loop.
- **Draggable Padlock Pin Epicenter**: Features a draggable Gold Padlock Pin (`🔑`) allowing users to reposition their search epicenter anywhere globally.
- **Dynamic Radius Filters**: Instant spatial filtering across 0.5 mi, 1 mi, 5 mi, 10 mi, 25 mi, with automatic 50-mile keyword expansion.

### 2.3 🏛️ Dynamic Safe Exchange Zones & Police Clerk Portal
- **50-State Municipal Geocoder**: Automatically displays 24/7 CCTV-monitored police station lobbies, public libraries, city halls, and fire stations.
- **Law Enforcement Property Clerk API Portal**: Read-only portal allowing police department property clerks to batch-upload items from station lost-and-found lockers directly to the local Weepers map.

### 2.4 🔍 Search-First Discovery & Typo-Tolerant Engine
- **Search Without Posting**: Enables users to search for lost items without mandatory posting.
- **Pre-Filled Broadcast Button**: 1-tap broadcast button pre-fills unmatched search terms into the post form.
- **Levenshtein Fuzzy Matcher**: Tolerates 1-2 character typos (e.g. `wlet` ➔ `wallet`, `sunglases` ➔ `sunglasses`).
- **Synonym Lookup Table**: Matches aliases across wallets, sunglasses, keys, phones, bags, jewelry, watches, and pets.

### 2.5 🔒 Two-Tier Blind Claim Verification Shield (Patent-Pending)
- **Tier 1 (Public View)**: General title, category badge, radius distance, and bounty. Exact stash photos and addresses remain locked.
- **Tier 2 (Blind Challenge)**: Claimants submit an answer to the finder's secret question (or pet microchip ID).
- **Unlock Trigger**: Correct answer unlocks stash micro-photo, precise coordinates, or safe exchange appointment details.

### 2.6 📦 Return Strategies
- **Digital Stash ("Dead Drop")**: On-site hidden return with locked micro-instructions and photos.
- **Safe Public Exchange Zone**: Pre-screened in-person meeting at a monitored public location.

### 2.7 💬 Challenge-Gated Zero-Spam Messaging
- Private 1-on-1 messaging drawer accessible ONLY after passing the Blind Claim challenge, featuring a 1-tap `[📍 Propose Safe Exchange Meeting]` button.

### 2.8 👤 User Profiles, Badges, & Voluntary Tipping
- **5.00 ★ Aura System**: Rating system reflecting return history and community trust.
- **15-Badge Evaluator Engine**: Dynamic badges (**Verified Citizen**, **Eagle Eye**, **Master Finder**, **Safe Trader**, **Pet Guardian**, **Community Pillar**).
- **0% Fee Voluntary Tipping**: Direct Venmo, CashApp, and Zelle handle links.

### 2.9 🤖 AI Visual Matching (Photo Similarity Engine)
- Computer vision engine comparing Found item/pet photos against Lost Notices, alerting owners when visual similarity exceeds 85%.

### 2.10 🔔 Geofenced "Good Samaritan Radar" Push Notifications
- Allows users to set up to 3 "Saved Watch Zones" (Home, Work, Campus) to receive push alerts when an item or pet is lost within 1 mile.

### 2.11 🏷️ Printable QR Code Property Tags
- Generates printable QR stickers for keys, water bottles, and pet collars allowing finders to notify owners instantly without exposing personal phone numbers.

### 2.12 💰 Optional Verified Bounty Escrow
- Allows owners to lock a cash reward in escrow, released to the finder upon verified physical return at a Safe Zone.

### 2.13 🌐 Multi-Language Localization (i18n)
- Full internationalization support for English, Spanish, French, and Portuguese.

---

## 3. 🛑 STRICT ANTI-REQUIREMENTS ("THINGS TO AVOID")

1. **NO Physical Custody or Warehousing**: Weepers shall NEVER store, transport, ship, or hold physical items or animals.
2. **NO Unverified Direct DMs**: Open, unsolicited messaging is strictly forbidden; communication requires passing a Blind Claim challenge.
3. **NO Forced Platform Fees**: Weepers takes a 0% cut of voluntary finder tips or rewards.
4. **NO Home Address Broadcasting**: Lost notices and lost pet alerts broadcast a broad 0.5-mile circle to protect home privacy.
5. **NO Mandatory Registration for Basic Search**: Exploratory map browsing and keyword searching are available to guest users without account creation.
6. **NO Permanent Downvote Lockout**: Good Standing threshold is set to $\ge 3.00$ ★ Aura to prevent unfair downvotes or delivery hiccups from locking out honest users.
7. **NO Base64 Payload Overflows**: Never send raw high-res camera base64 strings $> 50\text{ KB}$ directly inside database REST payloads.

---

## 4. 🤖 INSTRUCTIONS FOR AI CODE GENERATORS & DEVELOPERS

1. **Preserve Synchronous Map Rendering**: Never await async network requests inside `renderMapMarkers()`.
2. **UUID Generator**: Use RFC4122 v4 UUIDs for all primary keys via `generateUUID()`.
3. **Dual-Cloud Redundancy**: Always sync posts to both Supabase PostgreSQL Cloud DB and Vercel Edge Serverless Endpoint (`/api/items.js`).
4. **Network-First PWA**: Maintain Network-First caching strategy in `sw.js`.
