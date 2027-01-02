/* ============================================================
   FIREBASE SETUP
   ============================================================ */
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-app.js";
import {
  getFirestore, doc, getDoc, setDoc, onSnapshot
} from "https://www.gstatic.com/firebasejs/12.11.0/firebase-firestore.js";
import {
  getStorage, ref as storageRef, uploadBytes, getDownloadURL
} from "https://www.gstatic.com/firebasejs/12.11.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyCiSmfyfEUqmBxLhJ4ChLcNZSnAfwU6R7A",
  authDomain: "stock-mode.firebaseapp.com",
  projectId: "stock-mode",
  storageBucket: "stock-mode.firebasestorage.app",
  messagingSenderId: "850020458190",
  appId: "1:850020458190:web:aacf50ac9e1fd2e8893a9f",
  measurementId: "G-R9S7HTQL01"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const storage = getStorage(app);
const DOC_REF = doc(db, "stockApp", "data");

/* ============================================================
   ROLE / PIN
   ============================================================ */
const PINS = { admin: "1234", staff: "0000" };
let currentRole = null;

window.setRole = function (role) {
  currentRole = role;
  document.body.setAttribute("data-role", role || "");
  const badge = document.getElementById("roleBadge");
  if (badge) badge.textContent = role === "admin" ? "Admin" : role === "staff" ? "Staff" : "—";
  const lock = document.getElementById("lockScreen");
  if (lock) lock.classList.toggle("hidden", !!role);
  try { applyRoleToUI(); } catch (e) { console.error("applyRoleToUI failed:", e); }
  if (role) {
    const homeBtn = document.querySelector('.tabs button[data-tab="home"]');
    if (homeBtn) window.showPage("home", homeBtn);
  }
};

function applyRoleToUI() {
  const isStaff = currentRole === "staff";
  document.querySelectorAll(".admin-only").forEach(el => el.classList.toggle("hidden", isStaff));
  const visible = [...document.querySelectorAll('[role="tabpanel"]')]
    .filter(sec => !sec.classList.contains("hidden")).map(s => s.id);
  const restrictedForStaff = ["shipment", "alert", "reports", "settings"];
  if (isStaff && visible.some(v => restrictedForStaff.includes(v))) {
    window.showPage("home", document.querySelector('.tabs button[data-tab="home"]'));
  }
  document.querySelectorAll('.drawer-item.admin-only').forEach(el => el.classList.toggle("hidden", isStaff));
}

window.tryUnlock = function (role) { return window.__lockTry(role); };

window.lockApp = function () {
  window.setRole(null);
  window.closeDrawer();
  const pinEl = document.getElementById("pinInput");
  if (pinEl) { pinEl.value = ""; pinEl.focus(); }
  const errEl = document.getElementById("lockError");
  if (errEl) errEl.textContent = "";
  window.toast("App locked");
};

function requireAdmin(actionName) {
  if (currentRole === "admin") return true;
  window.toast(`🚫 ${actionName} is admin-only`);
  return false;
}

/* ============================================================
   THEME / COLOR
   ============================================================ */
const THEME_KEY = "stockTheme";
let currentTheme = localStorage.getItem(THEME_KEY) || "dark";
function applyTheme(theme) {
  currentTheme = theme;
  document.documentElement.setAttribute("data-theme", theme);
  const btn = document.getElementById("themeToggle");
  if (btn) btn.innerHTML = theme === "dark" ? "⏾" : "☀︎";
  localStorage.setItem(THEME_KEY, theme);
}
window.toggleTheme = function () { applyTheme(currentTheme === "dark" ? "light" : "dark"); };

const COLOR_KEY = "stockColor";
let currentColor = localStorage.getItem(COLOR_KEY) || "gold";
window.setAppColor = function (color) {
  currentColor = color;
  document.documentElement.setAttribute("data-color", color);
  localStorage.setItem(COLOR_KEY, color);
  document.querySelectorAll(".color-swatch").forEach(el => {
    el.classList.toggle("active", el.dataset.color === color);
  });
};

/* ============================================================
   STATE
   ============================================================ */
const weekdays = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const UNITS = ["can","bag","pack","bottle","case","dozen","bundle","piece","kilogram","gram"];

const ROSTER_SLOTS = [
  "Morning 06:00-10:00",
  "Morning 07:00-10:00",
  "Afternoon 11:30-14:30",
  "Afternoon for Prison 12:00-13:00",
  "Evening 15:30-18:00",
  "Night 18:30-21:30",
  "Night for Prison 19:00-20:00",
  "OFF"
];
const DEFAULT_PEOPLE = ["Shiman", "Asif", "Munira"];

const defaultItems = [
  "Black coffee","YeYe coffee","Coast milk","Cereal","Corn flakes","Chocos","Honey",
  "Peanut butter","Crumpy","Jam","Cream Crackers","Packet juice","Packet milk","Coke",
  "XL(small)","Bitter lemon","Becool juice","Orange","Apple","Watermelon","Pumpkin",
  "Papaya","Chilli powder","Chicken curry powder","Dry chilli","Tissue (small)",
  "Tissue (medium)","Kitchen tissue","Tissue box","Disposable cup","Garlic","Ginger",
  "Egg","Noodle","Spaghetti","Tuna chunks in oil","Green peas","Chilli sauce",
  "Chilli and garlic sauce","Tomato sauce","Soya sauce","Oyster sauce","Tomato paste",
  "Vanilla essence","Salt","Corn flour","Baking powder","Margarine","Basmati rice",
  "Dal","Aj no moto","Butter","Cheese","Whole chicken","Chicken breast",
  "Chicken drumsticks","Snickers","Plain yoghurt","Flavour yoghurt","Butter chicken",
  "Biryani","Atta","Black tea","Condensed milk","Fruit cocktail","Apollo chocolate cake",
  "Apollo pandan","Toothpick","Mama","Hand wash","Gloves","Fresh tomatoes",
  "Baked beans","Onions","Potato","Cooking oil","Beef","Parata","Chilli","Lemon"
];

const todayName = weekdays[new Date().getDay()];
let selectedDay = todayName;
let selectedUnit = "pack";

let stock = {
  days: {}, godown: [], pendingRequests: [], cutlery: [], cutleryHistory: [],
  collectionLog: [], menu: {},
  roster: {}, rosterDays: {}, rosterHistory: [], homeSettings: {},
  people: [...DEFAULT_PEOPLE]
};
let shipment = [];
let shipmentMeta = { supplier: "", date: "", notes: "" };
let shipmentHistory = [];
let activeHistoryId = null;
let godownFilter = "", catalogFilter = "", alertFilter = "";
let cutlerySearch = "", cutleryMonthFilter = "";
let cutleryEditingId = null;
let releaseEditingId = null;

let menuDay = todayName;
let menuEditingId = null;
let menuEditingMeal = null;
let menuOpenMeals = new Set();

let reportsExpanded = new Set();
let reportsPeriod = "this-month";
let reportsMonthFilter = "";
let reportsSearchFilter = "";

let settingsRosterDay = todayName;
let dragSourceSlotId = null;
let rosterHistoryFilter = "all";

function makeEmptyDay() { return { catalog: [], items: [], hidden: [] }; }
function nameKey(name) { return String(name || "").trim().toLowerCase(); }
function byName(a, b) {
  const an = typeof a === "string" ? a : (a?.name ?? "");
  const bn = typeof b === "string" ? b : (b?.name ?? "");
  return String(an).localeCompare(String(bn), undefined, { sensitivity: "base" });
}

function escapeHTML(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}
function escapeAttr(s) { return escapeHTML(s).replace(/`/g, "&#96;"); }

/* ============================================================
   SANITIZE
   ============================================================ */
function sanitizeStock(parsed) {
  const fresh = {
    days: {}, godown: [], shipment: [], shipmentMeta: {},
    shipmentHistory: [], pendingRequests: [], cutlery: [], cutleryHistory: [],
    collectionLog: [], menu: {},
    roster: {}, rosterDays: {}, rosterHistory: [], homeSettings: {},
    people: [...DEFAULT_PEOPLE]
  };
  weekdays.forEach(d => (fresh.days[d] = makeEmptyDay()));

  if (parsed && typeof parsed === "object" && parsed.days && typeof parsed.days === "object") {
    weekdays.forEach(day => {
      const d = parsed.days[day];
      if (d && typeof d === "object") {
        fresh.days[day] = {
          catalog: Array.isArray(d.catalog) ? d.catalog.filter(x => typeof x === "string") : [],
          items: Array.isArray(d.items)
            ? d.items.filter(it => it && typeof it.name === "string").map(it => ({
                id: typeof it.id === "string" ? it.id : uid(),
                name: it.name,
                qty: Math.max(0, Math.floor(Number(it.qty) || 0)),
                unit: UNITS.includes(it.unit) ? it.unit : "",
                collected: !!it.collected,
                collectedAt: typeof it.collectedAt === "string" ? it.collectedAt : ""
              })) : [],
          hidden: Array.isArray(d.hidden) ? d.hidden.filter(x => typeof x === "string") : []
        };
      }
    });
  }

  const sanitizeLedger = arr =>
    Array.isArray(arr)
      ? arr.filter(g => g && typeof g.name === "string").map(g => {
          const unit = UNITS.includes(g.unit) ? g.unit : "piece";
          const packSize = Math.max(0, Math.floor(Number(g.packSize) || 0));
          const packUnitRaw = typeof g.packUnit === "string" && UNITS.includes(g.packUnit) ? g.packUnit : "";
          const finalPackUnit = packUnitRaw && packSize >= 2 && packUnitRaw !== unit ? packUnitRaw : "";
          const finalPackSize = finalPackUnit ? packSize : 0;
          const rawAlertUnit = typeof g.alertUnit === "string" && UNITS.includes(g.alertUnit) ? g.alertUnit : "";
          const rawAlertQty = Math.max(0, Math.floor(Number(g.alertQty) || 0));
          const alertOn = typeof g.alertOn === "boolean" ? g.alertOn : rawAlertQty > 0;
          const finalAlertOn = !!(alertOn && rawAlertUnit);
          return {
            name: g.name, unit,
            packUnit: finalPackUnit, packSize: finalPackSize,
            base: Math.max(0, Math.floor(Number(g.base) || 0)),
            used: Math.max(0, Math.floor(Number(g.used) || 0)),
            alertOn: finalAlertOn,
            alertUnit: finalAlertOn ? rawAlertUnit : "",
            alertQty: finalAlertOn ? rawAlertQty : 0
          };
        })
      : [];
  fresh.godown = sanitizeLedger(parsed?.godown);

  fresh.shipment = Array.isArray(parsed?.shipment)
    ? parsed.shipment.filter(s => s && typeof s.name === "string" && Number(s.qty) > 0)
        .map(s => ({ name: s.name, qty: Math.max(1, Math.floor(Number(s.qty))), unit: UNITS.includes(s.unit) ? s.unit : "piece" }))
    : [];

  fresh.shipmentMeta = parsed?.shipmentMeta && typeof parsed.shipmentMeta === "object"
    ? {
        supplier: typeof parsed.shipmentMeta.supplier === "string" ? parsed.shipmentMeta.supplier : "",
        date: typeof parsed.shipmentMeta.date === "string" ? parsed.shipmentMeta.date : "",
        notes: typeof parsed.shipmentMeta.notes === "string" ? parsed.shipmentMeta.notes : ""
      } : { supplier: "", date: "", notes: "" };

  fresh.shipmentHistory = Array.isArray(parsed?.shipmentHistory)
    ? parsed.shipmentHistory.filter(h => h && typeof h.id === "string" && Array.isArray(h.items))
        .map(h => ({
          id: h.id,
          supplier: typeof h.supplier === "string" ? h.supplier : "",
          date: typeof h.date === "string" ? h.date : "",
          notes: typeof h.notes === "string" ? h.notes : "",
          shippedAt: typeof h.shippedAt === "string" ? h.shippedAt : new Date().toISOString(),
          shortfall: Array.isArray(h.shortfall)
            ? h.shortfall.filter(x => x && typeof x.name === "string").map(x => ({
                name: x.name,
                requested: Math.max(0, Math.floor(Number(x.requested) || 0)),
                deducted: Math.max(0, Math.floor(Number(x.deducted) || 0))
              })) : [],
          items: h.items.filter(it => it && typeof it.name === "string")
            .map(it => ({ name: it.name, qty: Math.max(1, Math.floor(Number(it.qty) || 1)), unit: UNITS.includes(it.unit) ? it.unit : "piece" }))
        })) : [];

  fresh.cutlery = Array.isArray(parsed?.cutlery)
    ? parsed.cutlery.filter(c => c && typeof c.name === "string" && nameKey(c.name))
        .map(c => ({
          id: typeof c.id === "string" ? c.id : uid(),
          name: c.name.trim().slice(0, 60),
          cultural: typeof c.cultural === "string" ? c.cultural.trim().slice(0, 60) : "",
          brand: typeof c.brand === "string" ? c.brand.trim().slice(0, 60) : "",
          qty: Math.max(0, Math.floor(Number(c.qty) || 0)),
          image: typeof c.image === "string" ? c.image.slice(0, 500) : "",
          createdAt: typeof c.createdAt === "string" ? c.createdAt : new Date().toISOString(),
          updatedAt: typeof c.updatedAt === "string" ? c.updatedAt : new Date().toISOString()
        })) : [];

  fresh.cutleryHistory = Array.isArray(parsed?.cutleryHistory)
    ? parsed.cutleryHistory
        .filter(h => h && typeof h.id === "string" && typeof h.itemName === "string")
        .map(h => {
          const isRelease = h.action === "release";
          return {
            id: h.id,
            itemId: typeof h.itemId === "string" ? h.itemId : "",
            itemName: h.itemName.slice(0, 60),
            itemCultural: typeof h.itemCultural === "string" ? h.itemCultural.slice(0, 60) : "",
            action: ["register","edit","delete","audit","release"].includes(h.action) ? h.action : "audit",
            counted: Math.max(0, Math.floor(Number(h.counted) || 0)),
            missing: Math.max(0, Math.floor(Number(h.missing) || 0)),
            broken: Math.max(0, Math.floor(Number(h.broken) || 0)),
            damaged: Math.max(0, Math.floor(Number(h.damaged) || 0)),
            rust: Math.max(0, Math.floor(Number(h.rust) || 0)),
            registeredAtTime: Math.max(0, Math.floor(Number(h.registeredAtTime) || 0)),
            delta: isRelease ? Math.min(0, Math.floor(Number(h.delta) || 0)) : 0,
            reason: isRelease && typeof h.reason === "string" ? h.reason.slice(0, 200) : "",
            unaccounted: Math.max(0, Math.floor(Number(h.unaccounted) || 0)),
            balanced: !!h.balanced,
            at: typeof h.at === "string" ? h.at : new Date().toISOString(),
            by: h.by === "staff" ? "staff" : "admin"
          };
        }).slice(0, 1000) : [];

  fresh.pendingRequests = Array.isArray(parsed?.pendingRequests)
    ? parsed.pendingRequests.filter(r => r && typeof r.name === "string" && nameKey(r.name))
        .map(r => ({
          id: typeof r.id === "string" ? r.id : uid(),
          name: r.name.trim().slice(0, 60),
          requestedBy: r.requestedBy === "admin" ? "admin" : "staff",
          at: typeof r.at === "string" ? r.at : new Date().toISOString()
        })) : [];

  fresh.collectionLog = Array.isArray(parsed?.collectionLog)
    ? parsed.collectionLog
        .filter(e => e && typeof e.itemName === "string")
        .map(e => ({
          id: typeof e.id === "string" && e.id ? e.id : uid(),
          itemName: e.itemName.slice(0, 60),
          day: typeof e.day === "string" ? e.day : "",
          qty: Math.max(0, Math.floor(Number(e.qty) || 0)),
          unit: UNITS.includes(e.unit) ? e.unit : "piece",
          baseQty: Math.max(0, Math.floor(Number(e.baseQty) || 0)),
          baseUnit: UNITS.includes(e.baseUnit) ? e.baseUnit : "",
          at: typeof e.at === "string" ? e.at : new Date().toISOString(),
          source: e.source === "manual" ? "manual" : "collect"
        }))
    : [];

  const MENU_KEYS = ["breakfast", "lunch", "eveningTea", "dinner"];
  weekdays.forEach(d => { fresh.menu[d] = { breakfast: [], lunch: [], eveningTea: [], dinner: [] }; });
  if (parsed && typeof parsed === "object" && parsed.menu && typeof parsed.menu === "object") {
    weekdays.forEach(day => {
      const m = parsed.menu[day];
      if (!m || typeof m !== "object") return;
      MENU_KEYS.forEach(meal => {
        const arr = Array.isArray(m[meal]) ? m[meal] : [];
        fresh.menu[day][meal] = arr
          .filter(x => x && typeof x.dish === "string" && x.dish.trim())
          .map(x => ({
            id: typeof x.id === "string" ? x.id : uid(),
            dish: x.dish.trim().slice(0, 80)
          }));
      });
    });
  }

  weekdays.forEach(d => {
    const r = parsed?.roster?.[d];
    const slots = Array.isArray(r?.slots) ? r.slots : [];
    fresh.roster[d] = {
      slots: slots
        .filter(s => s && typeof s === "object")
        .map(s => ({
          id: typeof s.id === "string" ? s.id : uid(),
          label: typeof s.label === "string" ? s.label.trim().slice(0, 40) : "Slot",
          person: typeof s.person === "string" ? s.person.trim().slice(0, 60) : ""
        }))
    };
  });

  fresh.rosterDays = {};
  if (parsed?.rosterDays && typeof parsed.rosterDays === "object") {
    Object.keys(parsed.rosterDays).forEach(dateKey => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
      const d = parsed.rosterDays[dateKey];
      const slots = Array.isArray(d?.slots) ? d.slots : [];
      fresh.rosterDays[dateKey] = {
        slots: slots
          .filter(s => s && typeof s === "object")
          .map(s => ({
            id: typeof s.id === "string" ? s.id : uid(),
            label: typeof s.label === "string" ? s.label.trim().slice(0, 40) : "Slot",
            person: typeof s.person === "string" ? s.person.trim().slice(0, 60) : ""
          }))
      };
    });
  }

  fresh.rosterHistory = Array.isArray(parsed?.rosterHistory)
    ? parsed.rosterHistory
        .filter(h => h && typeof h.id === "string" && typeof h.type === "string")
        .map(h => {
          const base = {
            id: h.id,
            type: ["swap","add","edit","delete"].includes(h.type) ? h.type : "swap",
            dateKey: typeof h.dateKey === "string" ? h.dateKey.slice(0, 10) : "",
            weekday: typeof h.weekday === "string" ? h.weekday : "",
            at: typeof h.at === "string" ? h.at : new Date().toISOString(),
            by: h.by === "staff" ? "staff" : "admin"
          };
          if (base.type === "swap") {
            return {
              ...base,
              fromLabel: typeof h.fromLabel === "string" ? h.fromLabel.slice(0, 40) : "",
              fromPerson: typeof h.fromPerson === "string" ? h.fromPerson.slice(0, 60) : "",
              toLabel: typeof h.toLabel === "string" ? h.toLabel.slice(0, 40) : "",
              toPerson: typeof h.toPerson === "string" ? h.toPerson.slice(0, 60) : ""
            };
          }
          return {
            ...base,
            label: typeof h.label === "string" ? h.label.slice(0, 40) : "",
            person: typeof h.person === "string" ? h.person.slice(0, 60) : "",
            note: typeof h.note === "string" ? h.note.slice(0, 200) : ""
          };
        }).slice(0, 2000) : [];

  if (Array.isArray(parsed?.people)) {
    const seen = new Set();
    const cleaned = [];
    parsed.people.forEach(p => {
      if (typeof p !== "string") return;
      const v = p.trim().slice(0, 60);
      if (!v) return;
      const k = nameKey(v);
      if (seen.has(k)) return;
      seen.add(k); cleaned.push(v);
    });
    DEFAULT_PEOPLE.forEach(p => { if (!seen.has(nameKey(p))) cleaned.push(p); });
    fresh.people = cleaned;
  }

  const hs = parsed?.homeSettings && typeof parsed.homeSettings === "object" ? parsed.homeSettings : {};
  fresh.homeSettings = {
    showMenu: hs.showMenu !== false,
    showRoster: hs.showRoster !== false,
    allowStaffSwap: hs.allowStaffSwap !== false
  };

  return fresh;
}

/* ============================================================
   LOAD / SAVE
   ============================================================ */
async function loadStockFromFirebase() {
  try {
    const snap = await getDoc(DOC_REF);
    if (snap.exists()) stock = sanitizeStock(snap.data());
    else { stock = sanitizeStock(null); await saveNow(); }
  } catch (e) {
    console.error("Firestore load failed:", e);
    window.toast("Failed to load data from Firebase");
    stock = sanitizeStock(null);
  }
  shipment = stock.shipment || [];
  shipmentMeta = stock.shipmentMeta || { supplier: "", date: "", notes: "" };
  shipmentHistory = stock.shipmentHistory || [];
}

let saveTimer = null;
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); }

async function saveNow() {
  try {
    stock.shipment = shipment;
    stock.shipmentMeta = shipmentMeta;
    stock.shipmentHistory = shipmentHistory;
    const plain = JSON.parse(JSON.stringify(stock));
    await setDoc(DOC_REF, plain);
  } catch (e) {
    console.error("Firestore save failed:", e);
    window.toast("Could not save data to Firebase");
  }
}

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

/* ============================================================
   HELPERS
   ============================================================ */
function currentDay() {
  if (!stock.days[selectedDay]) stock.days[selectedDay] = makeEmptyDay();
  return stock.days[selectedDay];
}
function dayItems() { return currentDay().items; }
function dayCatalog() { return currentDay().catalog; }

function syncCatalogFromGodown() {
  const day = currentDay();
  const hidden = new Set((day.hidden || []).map(nameKey));
  const names = stock.godown.map(g => g.name).filter(n => !hidden.has(nameKey(n))).sort(byName);
  day.catalog = names;
  const keep = new Set(names.map(nameKey));
  catalogUI = catalogUI.filter(c => keep.has(nameKey(c.name)));
  return names;
}

let toastTimer = null;
window.toast = function (msg) {
  const el = document.getElementById("toast");
  if (!el) { console.log("[toast]", msg); return; }
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 1800);
};
function toast(msg) { window.toast(msg); }

function itemHasPack(item) { return !!(item && item.packUnit && item.packSize >= 2); }

function formatQty(baseUnits, item) {
  const n = Math.max(0, Math.floor(baseUnits));
  if (!itemHasPack(item)) return `${n} ${item?.unit || ""}`.trim();
  const packs = Math.floor(n / item.packSize);
  const rem = n % item.packSize;
  if (packs === 0) return `${rem} ${item.unit}`;
  if (rem === 0) return `${packs} ${item.packUnit}`;
  return `${packs} ${item.packUnit} + ${rem} ${item.unit}`;
}

function toBaseQty(qty, unit, item) {
  const n = Math.max(0, Math.floor(Number(qty) || 0));
  if (itemHasPack(item) && unit === item.packUnit) return n * item.packSize;
  return n;
}

function findGodown(name) {
  const key = nameKey(name);
  return stock.godown.find(g => nameKey(g.name) === key);
}

function deductGodown(name, amount) {
  const g = findGodown(name);
  if (!g) return { deducted: 0, shortfall: amount, unit: "" };
  const want = Math.max(0, Math.floor(amount));
  const deducted = Math.min(want, g.base);
  g.base -= deducted;
  g.used += deducted;
  const shortfall = want - deducted;
  if (shortfall > 0) window.toast(`Only ${deducted} ${g.unit}(s) available in godown`);
  return { deducted, shortfall, unit: g.unit };
}

function refundGodown(name, amount) {
  const g = findGodown(name);
  if (!g) return;
  const want = Math.max(0, Math.floor(amount));
  const refund = Math.min(want, g.used);
  g.used -= refund;
  g.base += refund;
}

function isLowStock(g) {
  if (!g || !g.alertOn) return false;
  const threshold = toBaseQty(g.alertQty, g.alertUnit || g.unit, g);
  return g.base <= threshold;
}

/* ============================================================
   COLLECTION LOG
   ============================================================ */
function logCollection(item, dayName) {
  if (!item) return;
  const g = findGodown(item.name);
  const unit = item.unit || g?.unit || "piece";
  const baseQty = g ? toBaseQty(item.qty, unit, g) : item.qty;
  stock.collectionLog.push({
    id: uid(),
    itemName: item.name,
    day: dayName || selectedDay,
    qty: item.qty,
    unit,
    baseQty,
    baseUnit: g?.unit || unit,
    at: new Date().toISOString(),
    source: "collect"
  });
}

/* ============================================================
   DRAWER / NAV
   ============================================================ */
window.openDrawer = function () {
  document.getElementById("drawer").classList.add("open");
  document.getElementById("drawer").setAttribute("aria-hidden", "false");
  document.getElementById("drawerBackdrop").classList.remove("hidden");
};
window.closeDrawer = function () {
  document.getElementById("drawer").classList.remove("open");
  document.getElementById("drawer").setAttribute("aria-hidden", "true");
  document.getElementById("drawerBackdrop").classList.add("hidden");
};
window.drawerGo = function (page) {
  if (currentRole === "staff" && (page === "shipment" || page === "alert" || page === "reports" || page === "settings")) {
    window.toast("🚫 Admin only"); window.closeDrawer(); return;
  }
  window.showPage(page, document.querySelector(`.tabs button[data-tab="${page}"]`));
  window.closeDrawer();
};
window.showPage = function (page, button) {
  if (currentRole === "staff" && (page === "shipment" || page === "alert" || page === "reports" || page === "settings")) {
    window.toast("🚫 Admin only"); return;
  }
  document.body.setAttribute("data-page", page);
  document.querySelectorAll('[role="tabpanel"]').forEach(sec => {
    sec.classList.toggle("hidden", sec.id !== page);
  });
  document.querySelectorAll(".tabs button").forEach(b => b.classList.remove("active"));
  if (button) button.classList.add("active");
  document.querySelectorAll(".drawer-item").forEach(b => b.classList.remove("active"));
  const d = document.querySelector(`.drawer-item[data-nav="${page}"]`);
  if (d) d.classList.add("active");
};

/* ============================================================
   RENDER: DAYS
   ============================================================ */
function renderDays() {
  const wrap = document.getElementById("days");
  if (!wrap) return;
  wrap.innerHTML = weekdays.map(day => {
    const count = (stock.days[day]?.items || []).length;
    return `<button class="day ${day === selectedDay ? "active" : ""}" data-day="${escapeAttr(day)}" aria-pressed="${day === selectedDay}">
      <span class="dow">${day.slice(0, 3)}</span>
      ${count > 0 ? `<span class="dot" title="${count} item(s)"></span>` : ""}
    </button>`;
  }).join("");
  wrap.querySelectorAll("[data-day]").forEach(b => b.addEventListener("click", () => changeDay(b.dataset.day)));
}

window.changeDay = function (day) {
  selectedDay = day; catalogUI = []; catalogFilter = "";
  const input = document.getElementById("catalogSearch");
  if (input) input.value = "";
  const clearBtn = document.getElementById("catalogSearchClear");
  if (clearBtn) clearBtn.classList.add("hidden");
  syncCatalogFromGodown(); render();
};

/* ============================================================
   RENDER: CATALOG
   ============================================================ */
let catalogUI = [];
function syncCatalogUI() {
  const prev = new Map(catalogUI.map(c => [nameKey(c.name), c]));
  catalogUI = dayCatalog().map(name => {
    const found = prev.get(nameKey(name));
    const g = findGodown(name);
    return {
      name,
      checked: found ? found.checked : false,
      qty: found ? found.qty : "",
      unit: found?.unit || (g ? g.unit : "piece")
    };
  });
}

function renderPendingRequests() {
  const wrap = document.getElementById("pendingList");
  const card = document.getElementById("pendingCard");
  const badge = document.getElementById("pendingBadge");
  if (!wrap || !card) return;
  if (currentRole !== "admin") { card.classList.add("hidden"); return; }
  const n = stock.pendingRequests.length;
  if (badge) badge.textContent = String(n);
  card.classList.toggle("hidden", n === 0);
  if (n === 0) { wrap.innerHTML = ""; return; }
  wrap.innerHTML = stock.pendingRequests.map(r => `
    <div class="alert-item">
      <div>
        <div class="a-name">${escapeHTML(r.name)}</div>
        <div class="a-avail">${r.requestedBy} · ${new Date(r.at).toLocaleString()}</div>
      </div>
      <div class="a-controls">
        <button class="a-save" data-action="approve" data-id="${escapeAttr(r.id)}">Approve</button>
        <button class="a-clear" data-action="reject" data-id="${escapeAttr(r.id)}">Reject</button>
      </div>
    </div>`).join("");
  wrap.querySelectorAll('[data-action="approve"]').forEach(b => b.addEventListener("click", () => approveRequest(b.dataset.id)));
  wrap.querySelectorAll('[data-action="reject"]').forEach(b => b.addEventListener("click", () => rejectRequest(b.dataset.id)));
}

function renderCatalog() {
  syncCatalogFromGodown(); syncCatalogUI(); renderPendingRequests();
  const wrap = document.getElementById("catalog");
  if (!wrap) return;
  document.getElementById("catalogDayBadge").textContent = selectedDay;

  const reqBtn = document.getElementById("requestNewItemBtn");
  if (reqBtn) {
    const pendingForMe = currentRole === "staff"
      ? stock.pendingRequests.filter(r => r.requestedBy === "staff").length
      : stock.pendingRequests.length;
    reqBtn.textContent = pendingForMe ? `📩 Request new item · ${pendingForMe} pending` : "📩 Request new item";
  }

  const clearBtn = document.getElementById("catalogSearchClear");
  if (clearBtn) clearBtn.classList.toggle("hidden", catalogFilter === "");

  const filter = catalogFilter.toLowerCase();
  const visibleIdx = dayCatalog().map((name, i) => ({ name, i }))
    .filter(({ name }) => filter === "" || name.toLowerCase().includes(filter))
    .sort((a, b) => byName(a.name, b.name));

  if (dayCatalog().length === 0) {
    wrap.innerHTML = `<div class="empty">No items in godown yet.${currentRole === "admin" ? " Add one below." : ""}</div>`;
    updateAddSelectedBtn(); return;
  }
  if (visibleIdx.length === 0) {
    wrap.innerHTML = `<div class="empty">No items match "<strong>${escapeHTML(catalogFilter)}</strong>".</div>`;
    updateAddSelectedBtn(); return;
  }

  const alreadyOnDay = new Set(dayItems().map(i => nameKey(i.name)));
  const isStaff = currentRole === "staff";

  wrap.innerHTML = visibleIdx.map(({ name, i }) => {
    const onDay = alreadyOnDay.has(nameKey(name));
    const g = findGodown(name);
    const unitChoices = g ? [g.unit, ...(g.packUnit ? [g.packUnit] : [])] : ["piece"];
    const currentUnit = catalogUI[i]?.unit || (g ? g.unit : "piece");
    const unitOptions = unitChoices.map(u =>
      `<option value="${escapeAttr(u)}" ${currentUnit === u ? "selected" : ""}>${escapeHTML(u)}</option>`
    ).join("");

    return `<div class="item with-unit" data-idx="${i}">
      <input type="checkbox" ${catalogUI[i]?.checked ? "checked" : ""} data-check="${i}">
      <span class="name">${escapeHTML(name)}${onDay ? `<span class="badge">on ${selectedDay.slice(0,3)}</span>` : ""}</span>
      <input type="number" min="0" step="1" inputmode="numeric" placeholder="QTY"
             value="${escapeAttr(catalogUI[i]?.qty ?? "")}" data-qty="${i}">
      <select class="unit-select" data-unit="${i}">${unitOptions}</select>
      ${isStaff ? `<span style="width:34px;"></span>` : `<button class="btn-del" title="Hide ${escapeAttr(name)} from ${escapeAttr(selectedDay)}" data-del="${i}">✕</button>`}
    </div>`;
  }).join("");

  wrap.querySelectorAll("[data-check]").forEach(cb => {
    cb.addEventListener("change", () => onCheckChange(Number(cb.dataset.check), cb.checked));
  });
  wrap.querySelectorAll("[data-qty]").forEach(inp => {
    inp.addEventListener("input", () => onQtyInput(Number(inp.dataset.qty), inp.value));
  });
  wrap.querySelectorAll("[data-unit]").forEach(sel => {
    sel.addEventListener("change", () => onUnitChange(Number(sel.dataset.unit), sel.value));
  });
  wrap.querySelectorAll("[data-del]").forEach(b => {
    b.addEventListener("click", () => deleteCatalogItem(Number(b.dataset.del)));
  });
  updateAddSelectedBtn();
}

window.onCatalogSearch = function (value) {
  catalogFilter = String(value || "").trim();
  const clearBtn = document.getElementById("catalogSearchClear");
  if (clearBtn) clearBtn.classList.toggle("hidden", catalogFilter === "");
  renderCatalog();
};
window.clearCatalogSearch = function () {
  catalogFilter = "";
  const input = document.getElementById("catalogSearch");
  if (input) { input.value = ""; input.focus(); }
  const clearBtn = document.getElementById("catalogSearchClear");
  if (clearBtn) clearBtn.classList.add("hidden");
  renderCatalog();
};
window.onCheckChange = function (i, checked) {
  if (catalogUI[i]) catalogUI[i].checked = checked;
  updateAddSelectedBtn();
};
window.onQtyInput = function (i, value) {
  if (catalogUI[i]) catalogUI[i].qty = value;
  updateAddSelectedBtn();
};
window.onUnitChange = function (i, unit) {
  if (catalogUI[i]) catalogUI[i].unit = unit;
};
function updateAddSelectedBtn() {
  const btn = document.getElementById("addSelectedBtn");
  if (!btn) return;
  btn.disabled = !catalogUI.some(c => c.checked);
}

/* ============================================================
   BULK ADD
   ============================================================ */
window.bulkAddItemsToAllDays = function () {
  if (!requireAdmin("Seed godown")) return;
  const existing = new Set(stock.godown.map(g => nameKey(g.name)));
  const toAdd = defaultItems.filter(n => !existing.has(nameKey(n)));
  if (toAdd.length === 0) { window.toast("All default items already exist in godown"); return; }
  if (!confirm(`Add ${toAdd.length} default item(s) to godown with 0 stock?\n\n(Items already present are skipped.)`)) return;
  toAdd.forEach(name => {
    stock.godown.push({ name, unit: "piece", packUnit: "", packSize: 0, base: 0, used: 0, alertOn: false, alertUnit: "", alertQty: 0 });
    weekdays.forEach(d => {
      const day = stock.days[d];
      if (day?.hidden) day.hidden = day.hidden.filter(n => nameKey(n) !== nameKey(name));
    });
  });
  save(); renderCatalog(); renderGodown(); renderAlerts(); renderDays();
  window.toast(`✅ Added ${toAdd.length} default item(s) to godown`);
};

/* ============================================================
   ACTIONS: CATALOG
   ============================================================ */
window.deleteCatalogItem = function (i) {
  if (!requireAdmin("Hide item")) return;
  const name = dayCatalog()[i];
  if (name == null) return;
  const day = currentDay();
  if (!Array.isArray(day.hidden)) day.hidden = [];
  if (!day.hidden.some(n => nameKey(n) === nameKey(name))) day.hidden.push(name);
  const toRemove = day.items.filter(it => nameKey(it.name) === nameKey(name));
  toRemove.forEach(it => {
    if (it.collected) {
      const g = findGodown(it.name);
      const baseQty = g ? toBaseQty(it.qty, it.unit || g.unit, g) : it.qty;
      refundGodown(it.name, baseQty);
    }
  });
  day.items = day.items.filter(it => nameKey(it.name) !== nameKey(name));
  save(); renderCatalog(); renderUpdate(); renderDays(); renderGodown();
  window.toast(`"${name}" hidden for ${selectedDay}${toRemove.length ? ` · ${toRemove.length} update item removed` : ""}`);
};

window.addSelected = function () {
  let added = 0, merged = 0, replaced = 0, invalid = 0, overstocked = 0;
  dayCatalog().forEach((name, i) => {
    const ui = catalogUI[i];
    if (!ui || !ui.checked) return;
    const raw = String(ui.qty).trim();
    const qtyNum = Number(raw);
    if (raw === "" || !Number.isFinite(qtyNum) || qtyNum <= 0 || !Number.isInteger(qtyNum)) { invalid++; return; }
    const g = findGodown(name);
    const chosenUnit = ui.unit || (g ? g.unit : "piece");
    const key = nameKey(name);
    const existing = dayItems().find(item => nameKey(item.name) === key);
    if (existing) {
      if (existing.collected) {
        const exUnit = existing.unit || (g?.unit || "piece");
        const exBase = g ? toBaseQty(existing.qty, exUnit, g) : existing.qty;
        refundGodown(existing.name, exBase);
        existing.collected = false;
        existing.collectedAt = "";
        existing.qty = qtyNum;
        existing.unit = chosenUnit;
        replaced++;
      } else {
        existing.qty += qtyNum;
        existing.unit = chosenUnit;
        merged++;
      }
    } else {
      if (g && toBaseQty(qtyNum, chosenUnit, g) > g.base) overstocked++;
      dayItems().push({ id: uid(), name, qty: qtyNum, unit: chosenUnit, collected: false, collectedAt: "" });
      added++;
    }
    ui.checked = false; ui.qty = "";
  });
  save();
  if (added === 0 && merged === 0 && replaced === 0) {
    window.toast(invalid > 0 ? "Enter a valid positive quantity" : "Select items first");
    renderCatalog(); return;
  }
  renderDays(); renderCatalog(); renderUpdate(); renderGodown();
  const parts = [];
  if (added) parts.push(`${added} added`);
  if (merged) parts.push(`${merged} merged`);
  if (replaced) parts.push(`${replaced} re-added (replaced)`);
  window.toast(overstocked > 0 ? `${parts.join(", ")} · ${overstocked} exceed godown stock` : parts.join(", ") + ` → ${selectedDay}`);
  window.showPage("update", document.querySelector('.tabs button[data-tab="update"]'));
};

window.addGodownItemFromData = function () {
  if (!requireAdmin("Add item")) return;
  const input = document.getElementById("newName");
  const name = input.value.trim();
  if (!name) { window.toast("Enter an item name"); return; }
  if (findGodown(name)) { window.toast(`"${name}" already exists in godown`); return; }
  stock.godown.push({ name, unit: "piece", packUnit: "", packSize: 0, base: 0, used: 0, alertOn: false, alertUnit: "", alertQty: 0 });
  weekdays.forEach(d => {
    const day = stock.days[d];
    if (day?.hidden) day.hidden = day.hidden.filter(n => nameKey(n) !== nameKey(name));
  });
  save(); renderCatalog(); renderGodown(); renderAlerts(); renderDays();
  input.value = "";
  window.toast(`"${name}" added to godown (0 stock) — restock on Godown tab`);
};

window.requestNewItem = function () {
  const name = prompt("Item name to request:")?.trim();
  if (!name) return;
  if (findGodown(name)) { window.toast(`"${name}" is already in godown`); return; }
  if (stock.pendingRequests.some(r => nameKey(r.name) === nameKey(name))) {
    window.toast(`"${name}" is already pending`); return;
  }
  stock.pendingRequests.push({ id: uid(), name, requestedBy: currentRole === "staff" ? "staff" : "admin", at: new Date().toISOString() });
  save(); renderCatalog(); window.toast(`📩 Requested "${name}"`);
};

window.approveRequest = function (id) {
  if (!requireAdmin("Approve request")) return;
  const r = stock.pendingRequests.find(x => x.id === id);
  if (!r) return;
  if (!findGodown(r.name)) {
    stock.godown.push({ name: r.name, unit: "piece", packUnit: "", packSize: 0, base: 0, used: 0, alertOn: false, alertUnit: "", alertQty: 0 });
    weekdays.forEach(d => {
      const day = stock.days[d];
      if (day?.hidden) day.hidden = day.hidden.filter(n => nameKey(n) !== nameKey(r.name));
    });
  }
  stock.pendingRequests = stock.pendingRequests.filter(x => x.id !== id);
  save(); renderCatalog(); renderGodown(); renderAlerts(); renderDays();
  window.toast(`✅ Approved "${r.name}" — added to godown with 0 stock`);
};

window.rejectRequest = function (id) {
  if (!requireAdmin("Reject request")) return;
  const r = stock.pendingRequests.find(x => x.id === id);
  if (!r) return;
  stock.pendingRequests = stock.pendingRequests.filter(x => x.id !== id);
  save(); renderCatalog(); window.toast(`Rejected "${r.name}"`);
};

/* ============================================================
   ACTIONS: DAILY UPDATE
   ============================================================ */
window.toggleCollected = function (id, value) {
  const item = dayItems().find(x => x.id === id); if (!item) return;
  const g = findGodown(item.name);
  const unit = item.unit || g?.unit || "piece";
  const baseQty = g ? toBaseQty(item.qty, unit, g) : item.qty;
  if (value) {
    if (!item.collected) {
      deductGodown(item.name, baseQty);
      item.collected = true;
      item.collectedAt = new Date().toISOString();
      logCollection(item, selectedDay);
    }
  } else {
    if (item.collected) {
      refundGodown(item.name, baseQty);
      item.collected = false;
      item.collectedAt = "";
    }
  }
  save(); renderUpdate(); renderGodown();
};
window.increaseQty = function (id) {
  const item = dayItems().find(x => x.id === id); if (!item) return;
  const g = findGodown(item.name);
  const unit = item.unit || g?.unit || "piece";
  if (item.collected) {
    const oldBase = g ? toBaseQty(item.qty, unit, g) : item.qty;
    const newBase = g ? toBaseQty(item.qty + 1, unit, g) : item.qty + 1;
    refundGodown(item.name, oldBase);
    item.qty += 1;
    deductGodown(item.name, newBase);
    logCollection({ name: item.name, qty: 1, unit }, selectedDay);
  } else item.qty += 1;
  save(); renderUpdate(); renderGodown();
};
window.decreaseQty = function (id) {
  const item = dayItems().find(x => x.id === id); if (!item || item.qty <= 1) return;
  const g = findGodown(item.name);
  const unit = item.unit || g?.unit || "piece";
  if (item.collected) {
    const oldBase = g ? toBaseQty(item.qty, unit, g) : item.qty;
    const newBase = g ? toBaseQty(item.qty - 1, unit, g) : item.qty - 1;
    refundGodown(item.name, oldBase);
    item.qty -= 1;
    deductGodown(item.name, newBase);
  } else item.qty -= 1;
  save(); renderUpdate(); renderGodown();
};
window.directQtyChange = function (id, val) {
  const item = dayItems().find(x => x.id === id); if (!item) return;
  const newQty = Number(val);
  if (!Number.isFinite(newQty) || newQty < 1 || !Number.isInteger(newQty)) {
    window.toast("Must be a whole number of 1 or more"); renderUpdate(); return;
  }
  const g = findGodown(item.name);
  const unit = item.unit || g?.unit || "piece";
  if (item.collected) {
    const oldBase = g ? toBaseQty(item.qty, unit, g) : item.qty;
    const newBase = g ? toBaseQty(newQty, unit, g) : newQty;
    refundGodown(item.name, oldBase);
    item.qty = newQty;
    deductGodown(item.name, newBase);
  } else item.qty = newQty;
  save(); renderUpdate(); renderGodown();
};

window.removeUpdateItem = function (id) {
  if (!requireAdmin("Remove item")) return;
  const day = currentDay();
  const item = day.items.find(x => x.id === id);
  if (!item) return;
  if (!confirm(`Remove "${item.name}" from ${selectedDay}?\n\n(This does not remove it from the godown or from Reports.)`)) return;
  if (item.collected) {
    const g = findGodown(item.name);
    const baseQty = g ? toBaseQty(item.qty, item.unit || g.unit, g) : item.qty;
    refundGodown(item.name, baseQty);
  }
  day.items = day.items.filter(x => x.id !== id);
  save(); renderUpdate(); renderDays(); renderCatalog(); renderGodown();
  window.toast(`Removed "${item.name}" from ${selectedDay}`);
};

window.clearCollected = function () {
  if (!requireAdmin("Remove collected")) return;
  const day = currentDay(); const before = day.items.length;
  day.items = day.items.filter(x => !x.collected);
  const removed = before - day.items.length;
  save(); renderUpdate(); renderDays(); renderCatalog(); renderGodown();
  window.toast(removed ? `Removed ${removed} collected item${removed > 1 ? "s" : ""}` : "Nothing collected to remove");
};
window.resetDay = function () {
  if (!requireAdmin("Reset day")) return;
  if (!confirm(`Reset all items for ${selectedDay}? This cannot be undone.\n\n(Reports history is preserved.)`)) return;
  stock.days[selectedDay].items.forEach(item => {
    if (item.collected) {
      const g = findGodown(item.name);
      const baseQty = g ? toBaseQty(item.qty, item.unit || g.unit, g) : item.qty;
      refundGodown(item.name, baseQty);
    }
  });
  stock.days[selectedDay].items = [];
  save(); renderUpdate(); renderDays(); renderCatalog(); renderGodown();
  window.toast(`${selectedDay} update reset`);
};
window.selectAllRemaining = function () {
  let n = 0, short = 0;
  dayItems().forEach(item => {
    if (!item.collected) {
      const g = findGodown(item.name);
      const unit = item.unit || g?.unit || "piece";
      const baseQty = g ? toBaseQty(item.qty, unit, g) : item.qty;
      const res = deductGodown(item.name, baseQty);
      if (res.shortfall > 0) short++;
      item.collected = true;
      item.collectedAt = new Date().toISOString();
      logCollection(item, selectedDay);
      n++;
    }
  });
  save(); renderUpdate(); renderGodown();
  if (n) window.toast(short > 0 ? `Marked ${n} collected (${short} short on stock)` : `Marked ${n} as collected`);
};
window.unselectAll = function () {
  dayItems().forEach(item => {
    if (item.collected) {
      const g = findGodown(item.name);
      const unit = item.unit || g?.unit || "piece";
      const baseQty = g ? toBaseQty(item.qty, unit, g) : item.qty;
      refundGodown(item.name, baseQty);
      item.collected = false;
      item.collectedAt = "";
    }
  });
  save(); renderUpdate(); renderGodown(); window.toast("Unmarked all (reports history preserved)");
};

/* ============================================================
   RENDER: UPDATE
   ============================================================ */
function renderUpdate() {
  const items = dayItems();
  const total = items.length;
  const collected = items.filter(x => x.collected).length;
  const remaining = total - collected;
  document.getElementById("dayBadge").textContent = selectedDay;
  document.getElementById("statCollected").textContent = collected;
  document.getElementById("statTotal").textContent = total;
  document.getElementById("statRemaining").textContent = remaining;

  const list = document.getElementById("updateList");
  if (total === 0) {
    list.innerHTML = `<div class="empty">No items for ${selectedDay} yet.<br>Add some from the "Daily stock data" tab.</div>`;
    return;
  }
  const isStaff = currentRole === "staff";
  const sorted = [...items].sort((a, b) => {
    const d = Number(a.collected) - Number(b.collected);
    return d !== 0 ? d : byName(a.name, b.name);
  });
  list.innerHTML = sorted.map(item => {
    const g = findGodown(item.name);
    const unitLabel = g ? g.unit : "";
    const removeBtn = isStaff ? "" : `<button class="row-del" title="Remove from ${escapeAttr(selectedDay)}" data-delrow="${escapeAttr(item.id)}">✕</button>`;
    return `<div class="item update-row">
      <input type="checkbox" ${item.collected ? "checked" : ""} data-toggle="${escapeAttr(item.id)}">
      <span class="name ${item.collected ? "done" : ""}">${escapeHTML(item.name)} <small style="color:var(--text-muted)">${escapeHTML(item.unit || unitLabel)}</small></span>
      <div class="qty-controls">
        <button data-qact="dec" data-id="${escapeAttr(item.id)}" aria-label="Decrease">-</button>
        <input type="number" min="1" step="1" inputmode="numeric" value="${item.qty}" data-qdir="${escapeAttr(item.id)}">
        <button data-qact="inc" data-id="${escapeAttr(item.id)}" aria-label="Increase">+</button>
      </div>
      ${removeBtn}
    </div>`;
  }).join("");

  list.querySelectorAll("[data-toggle]").forEach(cb => {
    cb.addEventListener("change", () => toggleCollected(cb.dataset.toggle, cb.checked));
  });
  list.querySelectorAll("[data-qact]").forEach(btn => {
    btn.addEventListener("click", () => {
      if (btn.dataset.qact === "inc") increaseQty(btn.dataset.id);
      else decreaseQty(btn.dataset.id);
    });
  });
  list.querySelectorAll("[data-qdir]").forEach(inp => {
    inp.addEventListener("change", () => directQtyChange(inp.dataset.qdir, inp.value));
  });
  list.querySelectorAll("[data-delrow]").forEach(btn => {
    btn.addEventListener("click", () => removeUpdateItem(btn.dataset.delrow));
  });
}

/* ============================================================
   RENDER: GODOWN
   ============================================================ */
function renderGodown() {
  const wrap = document.getElementById("godownList"); if (!wrap) return;
  const filter = godownFilter.toLowerCase();
  let visible = filter
    ? stock.godown.map((g, i) => ({ g, i })).filter(({ g }) => g.name.toLowerCase().includes(filter))
    : stock.godown.map((g, i) => ({ g, i }));
  const clearBtn = document.getElementById("godownSearchClear");
  if (clearBtn) clearBtn.classList.toggle("hidden", filter === "");

  if (stock.godown.length === 0) {
    wrap.innerHTML = `<div class="empty">No godown items yet. Add one above.</div>`;
    renderUnitPicker(); populatePackUnitSelect(); return;
  }
  if (visible.length === 0) {
    wrap.innerHTML = `<div class="empty">No items match "<strong>${escapeHTML(godownFilter)}</strong>".</div>`;
    renderUnitPicker(); populatePackUnitSelect(); return;
  }

  visible.sort((a, b) => {
    const lowDiff = Number(isLowStock(b.g)) - Number(isLowStock(a.g));
    if (lowDiff !== 0) return lowDiff;
    return byName(a.g.name, b.g.name);
  });

  const isStaff = currentRole === "staff";
  const header = `<div class="godown-row godown-header">
    <span class="g-name">Item</span><span class="g-unit">Unit</span>
    <span class="g-num">Total</span><span class="g-num">Used</span><span class="g-num">Avail</span><span></span>
  </div>`;

  const rows = visible.map(({ g, i }) => {
    const inShipment = shipment.some(s => nameKey(s.name) === nameKey(g.name));
    const totalBase = g.base + g.used;
    const low = isLowStock(g);
    return `<div class="godown-row ${low ? "low-stock" : ""}">
      <span class="g-name">${escapeHTML(g.name)}</span>
      <span class="g-unit">${escapeHTML(g.unit)}${g.packUnit ? ` / ${escapeHTML(g.packUnit)}` : ""}</span>
      <span class="g-num">${escapeHTML(formatQty(totalBase, g))}</span>
      <span class="g-num used">${escapeHTML(formatQty(g.used, g))}</span>
      <span class="g-num avail">${escapeHTML(formatQty(g.base, g))}</span>
      ${isStaff ? `<span style="width:36px;"></span>` : `<button class="btn-del" title="Delete ${escapeAttr(g.name)}" data-delgodown="${i}">✕</button>`}
      ${low ? `<span class="g-alert-tag">⚠️ LOW STOCK — alert at ${escapeHTML(formatQty(toBaseQty(g.alertQty, g.alertUnit || g.unit, g), g))}</span>` : ""}
      <div class="restock">
        <input type="number" id="restock${i}" min="1" step="1" inputmode="numeric" placeholder="Restock qty" data-restock="${i}">
        <select id="restockUnit${i}">
          <option value="${g.unit}">${g.unit}</option>
          ${g.packUnit ? `<option value="${g.packUnit}">${g.packUnit}</option>` : ""}
        </select>
        <button data-restockbtn="${i}">Restock</button>
        ${isStaff ? "" : `<button data-editpack="${i}" title="Set Pack Unit">⚙</button>`}
        ${isStaff ? "" : `<button class="add-to-shipment ${inShipment ? "added" : ""}" title="${inShipment ? "Remove" : "Add"} ${escapeAttr(g.name)} ${inShipment ? "from" : "to"} shipment" data-shiptoggle="${escapeAttr(g.name)}">${inShipment ? "✓" : "+"}</button>`}
      </div>
    </div>`;
  }).join("");

  wrap.innerHTML = header + rows;

  wrap.querySelectorAll("[data-restock]").forEach(inp => {
    inp.addEventListener("keydown", e => { if (e.key === "Enter") restockGodown(Number(inp.dataset.restock)); });
  });
  wrap.querySelectorAll("[data-restockbtn]").forEach(b => b.addEventListener("click", () => restockGodown(Number(b.dataset.restockbtn))));
  wrap.querySelectorAll("[data-editpack]").forEach(b => b.addEventListener("click", () => editGodownPack(Number(b.dataset.editpack))));
  wrap.querySelectorAll("[data-shiptoggle]").forEach(b => b.addEventListener("click", () => toggleShipment(b.dataset.shiptoggle)));
  wrap.querySelectorAll("[data-delgodown]").forEach(b => b.addEventListener("click", () => deleteGodownItem(Number(b.dataset.delgodown))));

  renderUnitPicker();
  populatePackUnitSelect();
}

function populatePackUnitSelect() {
  const sel = document.getElementById("godownPackUnit");
  if (!sel) return;
  const current = sel.value;
  sel.innerHTML = `<option value="">— none —</option>` +
    UNITS.filter(u => u !== selectedUnit).map(u =>
      `<option value="${escapeAttr(u)}" ${current === u ? "selected" : ""}>${escapeHTML(u)}</option>`
    ).join("");
}

window.onGodownSearch = function (value) {
  godownFilter = String(value || "").trim();
  const clearBtn = document.getElementById("godownSearchClear");
  if (clearBtn) clearBtn.classList.toggle("hidden", godownFilter === "");
  renderGodown();
};
window.clearGodownSearch = function () {
  godownFilter = "";
  const input = document.getElementById("godownSearch");
  if (input) { input.value = ""; input.focus(); }
  const clearBtn = document.getElementById("godownSearchClear");
  if (clearBtn) clearBtn.classList.add("hidden");
  renderGodown();
};

function renderUnitPicker() {
  const wrap = document.getElementById("godownUnitPicker");
  if (!wrap) return;
  wrap.innerHTML = UNITS.map(u => `<button class="${u === selectedUnit ? "active" : ""}" data-unit="${escapeAttr(u)}">${u}</button>`).join("");
  wrap.querySelectorAll("[data-unit]").forEach(b => b.addEventListener("click", () => pickUnit(b.dataset.unit)));
}
window.pickUnit = function (u) { selectedUnit = u; renderUnitPicker(); populatePackUnitSelect(); };

window.onGodownPackUnitChange = function () {
  const unitSel = document.getElementById("godownPackUnit");
  const sizeEl = document.getElementById("godownPackSize");
  if (!unitSel || !sizeEl) return;
  sizeEl.disabled = !unitSel.value;
  if (!unitSel.value) sizeEl.value = "";
};

window.addGodownItem = function () {
  if (!requireAdmin("Add godown item")) return;
  const nameEl = document.getElementById("godownName");
  const qtyEl = document.getElementById("godownQty");
  const name = nameEl.value.trim();
  const qty = Number(qtyEl.value);
  if (!name) { window.toast("Enter an item name"); return; }
  if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty)) { window.toast("Enter a valid positive quantity"); return; }
  if (!UNITS.includes(selectedUnit)) { window.toast("Pick a base unit"); return; }
  if (findGodown(name)) { window.toast(`"${name}" already in godown — use Restock`); return; }
  const pu = document.getElementById("godownPackUnit");
  const ps = document.getElementById("godownPackSize");
  const packUnit = pu ? pu.value : "";
  const packSize = ps ? Number(ps.value) : 0;
  const finalPackUnit = (packUnit && UNITS.includes(packUnit) && packSize >= 2 && packUnit !== selectedUnit) ? packUnit : "";
  const finalPackSize = finalPackUnit ? Math.floor(packSize) : 0;
  stock.godown.push({ name, unit: selectedUnit, packUnit: finalPackUnit, packSize: finalPackSize, base: qty, used: 0, alertOn: false, alertUnit: "", alertQty: 0 });
  weekdays.forEach(d => {
    const day = stock.days[d];
    if (day && Array.isArray(day.hidden)) day.hidden = day.hidden.filter(n => nameKey(n) !== nameKey(name));
  });
  save();
  nameEl.value = ""; qtyEl.value = "";
  if (pu) pu.value = "";
  if (ps) { ps.value = ""; ps.disabled = true; }
  renderGodown(); renderCatalog(); renderAlerts();
  window.toast(`Added "${name}"`);
};

window.restockGodown = function (i) {
  const g = stock.godown[i]; if (!g) return;
  const input = document.getElementById(`restock${i}`);
  const unitSel = document.getElementById(`restockUnit${i}`);
  const raw = Number(input.value);
  if (!Number.isFinite(raw) || raw <= 0 || !Number.isInteger(raw)) { window.toast("Enter a valid restock quantity"); return; }
  const unit = unitSel ? unitSel.value : g.unit;
  const addBase = toBaseQty(raw, unit, g);
  g.base += addBase;
  save(); renderGodown();
  window.toast(`Restocked ${formatQty(addBase, g)} of "${g.name}"`);
};

window.editGodownPack = function (i) {
  if (!requireAdmin("Edit pack")) return;
  const g = stock.godown[i]; if (!g) return;
  const unitList = UNITS.filter(u => u !== g.unit).join(", ");
  const pu = prompt(`Pack unit for "${g.name}" (base unit: ${g.unit}).\nLeave blank for none.\nAvailable: ${unitList}`, g.packUnit || "");
  if (pu === null) return;
  const packUnit = pu.trim().toLowerCase();
  if (packUnit === "") { g.packUnit = ""; g.packSize = 0; save(); renderGodown(); window.toast(`Pack cleared for "${g.name}"`); return; }
  if (!UNITS.includes(packUnit) || packUnit === g.unit) { window.toast(`Invalid pack unit — must be one of: ${unitList}`); return; }
  const ps = prompt(`How many ${g.unit} in 1 ${packUnit}?`, g.packSize || "12");
  if (ps === null) return;
  const n = Number(ps);
  if (!Number.isFinite(n) || n < 2 || !Number.isInteger(n)) { window.toast("Pack size must be a whole number ≥ 2"); return; }
  g.packUnit = packUnit; g.packSize = Math.floor(n);
  save(); renderGodown(); window.toast(`"${g.name}" now packs ${g.packSize} ${g.unit} per ${g.packUnit}`);
};

window.deleteGodownItem = function (i) {
  if (!requireAdmin("Delete godown item")) return;
  const g = stock.godown[i]; if (!g) return;
  if (!confirm(`Delete "${g.name}" from godown?\n\nThis removes it from all days and any pending shipment references to it.\n\n(Reports history is preserved.)`)) return;
  const key = nameKey(g.name);
  stock.godown.splice(i, 1);
  weekdays.forEach(d => {
    const day = stock.days[d]; if (!day) return;
    if (Array.isArray(day.hidden)) day.hidden = day.hidden.filter(n => nameKey(n) !== key);
    if (Array.isArray(day.items)) day.items = day.items.filter(it => nameKey(it.name) !== key);
  });
  shipment = shipment.filter(s => nameKey(s.name) !== key);
  save(); renderGodown(); renderCatalog(); renderAlerts(); renderShipment(); renderDays(); renderUpdate();
  window.toast(`Deleted "${g.name}"`);
};

/* ============================================================
   ALERT SETTINGS
   ============================================================ */
function renderAlerts() {
  if (currentRole === "staff") return;
  const wrap = document.getElementById("alertList"); if (!wrap) return;
  const filter = alertFilter.toLowerCase();
  const visible = (filter ? stock.godown.filter(g => g.name.toLowerCase().includes(filter)) : [...stock.godown]).sort((a, b) => byName(a.name, b.name));
  const clearBtn = document.getElementById("alertSearchClear");
  if (clearBtn) clearBtn.classList.toggle("hidden", filter === "");

  if (stock.godown.length === 0) { wrap.innerHTML = `<div class="empty">No godown items yet. Add items on the Godown page first.</div>`; return; }
  if (visible.length === 0) { wrap.innerHTML = `<div class="empty">No items match "<strong>${escapeHTML(alertFilter)}</strong>".</div>`; return; }

  wrap.innerHTML = visible.map(g => {
    const idx = stock.godown.indexOf(g);
    const low = isLowStock(g);
    const unitOpts = UNITS.map(u => `<option value="${u}" ${g.alertUnit === u ? "selected" : ""}>${u}</option>`).join("");
    return `<div class="alert-item ${low ? "low" : ""}">
      <div>
        <div class="a-name">${escapeHTML(g.name)}</div>
        <div class="a-avail">Avail: <strong>${escapeHTML(formatQty(g.base, g))}</strong> · base unit: ${escapeHTML(g.unit)}</div>
      </div>
      <span class="a-state ${g.alertOn ? "on" : ""}">${g.alertOn ? "ACTIVE" : "OFF"}</span>
      <div class="a-controls">
        <select id="alertUnit${idx}">${unitOpts}</select>
        <input type="number" id="alertQty${idx}" min="0" step="1" inputmode="numeric" placeholder="Avail amount" value="${g.alertOn ? g.alertQty : ""}">
        <button class="a-save" data-savealert="${idx}">Save</button>
        <button class="a-clear" data-clearalert="${idx}">Clear</button>
      </div>
    </div>`;
  }).join("");

  wrap.querySelectorAll("[data-savealert]").forEach(b => b.addEventListener("click", () => saveAlert(Number(b.dataset.savealert))));
  wrap.querySelectorAll("[data-clearalert]").forEach(b => b.addEventListener("click", () => clearAlert(Number(b.dataset.clearalert))));
}

window.onAlertSearch = function (value) {
  alertFilter = String(value || "").trim();
  const clearBtn = document.getElementById("alertSearchClear");
  if (clearBtn) clearBtn.classList.toggle("hidden", alertFilter === "");
  renderAlerts();
};
window.clearAlertSearch = function () {
  alertFilter = "";
  const input = document.getElementById("alertSearch");
  if (input) { input.value = ""; input.focus(); }
  const clearBtn = document.getElementById("alertSearchClear");
  if (clearBtn) clearBtn.classList.add("hidden");
  renderAlerts();
};
window.saveAlert = function (i) {
  if (!requireAdmin("Alert settings")) return;
  const g = stock.godown[i]; if (!g) return;
  const unitSel = document.getElementById(`alertUnit${i}`);
  const qtyEl = document.getElementById(`alertQty${i}`);
  const unit = unitSel ? unitSel.value : g.unit;
  const qty = Number(qtyEl.value);
  if (!UNITS.includes(unit)) { window.toast("Pick a valid unit"); return; }
  if (!Number.isFinite(qty) || qty < 0 || !Number.isInteger(qty)) { window.toast("Enter an alert amount ≥ 0"); return; }
  g.alertUnit = unit; g.alertQty = Math.floor(qty); g.alertOn = true;
  save(); renderAlerts(); renderGodown();
  window.toast(`Alert set for "${g.name}" at ${formatQty(toBaseQty(g.alertQty, unit, g), g)}`);
};
window.clearAlert = function (i) {
  if (!requireAdmin("Alert settings")) return;
  const g = stock.godown[i]; if (!g) return;
  g.alertUnit = ""; g.alertQty = 0; g.alertOn = false;
  save(); renderAlerts(); renderGodown(); window.toast(`Alert cleared for "${g.name}"`);
};

/* ============================================================
   SHIPMENT
   ============================================================ */
function renderShipment() {
  if (currentRole === "staff") return;
  const wrap = document.getElementById("shipmentList");
  const actions = document.getElementById("shipmentActions");
  const actions2 = document.getElementById("shipmentActionRow2");
  const badge = document.getElementById("shipmentCountBadge");
  const supplierEl = document.getElementById("shipmentSupplier");
  const dateEl = document.getElementById("shipmentDate");
  const notesEl = document.getElementById("shipmentNotes");
  if (!wrap) return;

  shipment.sort(byName);
  if (badge) badge.textContent = `${shipment.length} item${shipment.length === 1 ? "" : "s"}`;
  if (supplierEl && document.activeElement !== supplierEl) supplierEl.value = shipmentMeta.supplier || "";
  if (dateEl && document.activeElement !== dateEl) dateEl.value = shipmentMeta.date || "";
  if (notesEl && document.activeElement !== notesEl) notesEl.value = shipmentMeta.notes || "";

  if (shipment.length === 0) {
    wrap.innerHTML = `<div class="empty">No items in shipment yet.</div>`;
    if (actions) actions.style.display = "none";
    if (actions2) actions2.style.display = "none";
    return;
  }

  wrap.innerHTML = shipment.map((s, i) => {
    const g = findGodown(s.name);
    let unitOptions = `<option value="${s.unit}" selected>${s.unit}</option>`;
    if (g) {
      unitOptions = `<option value="${g.unit}" ${s.unit === g.unit ? "selected" : ""}>${g.unit}</option>`;
      if (g.packUnit) unitOptions += `<option value="${g.packUnit}" ${s.unit === g.packUnit ? "selected" : ""}>${g.packUnit}</option>`;
    }
    return `<div class="shipment-row">
      <span class="s-name">${escapeHTML(s.name)}</span>
      <input type="number" min="1" step="1" inputmode="numeric" value="${s.qty}" data-shipqty="${i}">
      <select class="s-unit-select" data-shipunit="${i}">${unitOptions}</select>
      <button class="btn-del" title="Remove ${escapeAttr(s.name)}" data-shipdel="${i}">✕</button>
    </div>`;
  }).join("");

  wrap.querySelectorAll("[data-shipqty]").forEach(inp => inp.addEventListener("change", () => updateShipmentQty(Number(inp.dataset.shipqty), inp.value)));
  wrap.querySelectorAll("[data-shipunit]").forEach(sel => sel.addEventListener("change", () => updateShipmentUnit(Number(sel.dataset.shipunit), sel.value)));
  wrap.querySelectorAll("[data-shipdel]").forEach(b => b.addEventListener("click", () => removeShipmentItem(Number(b.dataset.shipdel))));

  if (actions) actions.style.display = "flex";
  if (actions2) actions2.style.display = "flex";
}

window.updateShipmentUnit = function (i, unit) {
  if (!requireAdmin("Shipment")) return;
  const s = shipment[i]; if (!s) return;
  s.unit = unit; save();
};
window.onShipmentMetaInput = function () {
  if (!requireAdmin("Shipment")) return;
  const supplierEl = document.getElementById("shipmentSupplier");
  const dateEl = document.getElementById("shipmentDate");
  const notesEl = document.getElementById("shipmentNotes");
  shipmentMeta = { supplier: supplierEl.value.trim(), date: dateEl.value, notes: notesEl.value.trim() };
  save();
};
window.toggleShipment = function (name) {
  if (!requireAdmin("Shipment")) return;
  const key = nameKey(name);
  const idx = shipment.findIndex(s => nameKey(s.name) === key);
  if (idx >= 0) { shipment.splice(idx, 1); window.toast(`Removed "${name}" from shipment`); }
  else { const g = findGodown(name); shipment.push({ name, qty: 1, unit: g ? g.unit : "piece" }); window.toast(`Added "${name}" to shipment`); }
  save(); renderGodown(); renderShipment();
};
window.updateShipmentQty = function (i, value) {
  if (!requireAdmin("Shipment")) return;
  const s = shipment[i]; if (!s) return;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || !Number.isInteger(n)) { window.toast("Invalid quantity"); renderShipment(); return; }
  s.qty = n; save();
};
window.removeShipmentItem = function (i) {
  if (!requireAdmin("Shipment")) return;
  if (!shipment[i]) return;
  const name = shipment[i].name;
  shipment.splice(i, 1);
  save(); renderGodown(); renderShipment(); window.toast(`Removed "${name}" from shipment`);
};
window.clearShipment = function () {
  if (!requireAdmin("Shipment")) return;
  if (shipment.length === 0) return;
  if (!confirm("Clear the entire shipment order?")) return;
  shipment = []; shipmentMeta = { supplier: "", date: "", notes: "" };
  save(); renderGodown(); renderShipment(); window.toast("Shipment cleared");
};

/* ============================================================
   PDF
   ============================================================ */
function buildShipmentPDF(items, meta, opts = {}) {
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 48, pageW = pdf.internal.pageSize.getWidth(), pageH = pdf.internal.pageSize.getHeight();
  const supplier = (meta.supplier || "").trim(), dateStr = meta.date || new Date().toISOString().slice(0, 10);
  const notes = (meta.notes || "").trim(), isHistory = !!opts.history;

  pdf.setFillColor(244, 189, 34); pdf.rect(0, 0, pageW, 70, "F");
  pdf.setTextColor(0, 0, 0); pdf.setFont("helvetica", "bold"); pdf.setFontSize(20);
  pdf.text(isHistory ? "SHIPMENT RECORD" : "SHIPMENT ORDER", margin, 42);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
  pdf.text(isHistory && opts.shippedAt ? `Shipped: ${new Date(opts.shippedAt).toLocaleString()}` : `Date: ${dateStr}`, pageW - margin, 30, { align: "right" });
  pdf.text(`Generated: ${new Date().toLocaleString()}`, pageW - margin, 46, { align: "right" });

  let y = 100;
  if (supplier) {
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(11); pdf.setTextColor(90, 90, 90); pdf.text("TO", margin, y);
    pdf.setTextColor(0, 0, 0); pdf.setFont("helvetica", "normal"); pdf.setFontSize(12); pdf.text(supplier, margin + 40, y); y += 20;
  }
  if (notes) {
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(11); pdf.setTextColor(90, 90, 90); pdf.text("NOTES", margin, y);
    pdf.setTextColor(0, 0, 0); pdf.setFont("helvetica", "normal"); pdf.setFontSize(11);
    const noteLines = pdf.splitTextToSize(notes, pageW - margin * 2 - 50);
    pdf.text(noteLines, margin + 55, y); y += noteLines.length * 14 + 10;
  }

  y += 14;
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(11); pdf.setTextColor(90, 90, 90);
  pdf.text("#", margin, y); pdf.text("ITEM", margin + 30, y);
  pdf.text("QTY", pageW - margin - 120, y, { align: "right" });
  pdf.text("UNIT", pageW - margin - 20, y, { align: "right" });
  pdf.setDrawColor(200); pdf.line(margin, y + 6, pageW - margin, y + 6); y += 24;

  pdf.setTextColor(0, 0, 0); pdf.setFont("helvetica", "normal"); pdf.setFontSize(12);
  const unitTotals = {};
  items.forEach((s, i) => {
    if (y > pageH - 80) { pdf.addPage(); y = 60; }
    pdf.text(String(i + 1), margin, y);
    pdf.text(String(s.name).slice(0, 60), margin + 30, y);
    pdf.text(String(s.qty), pageW - margin - 120, y, { align: "right" });
    pdf.text(s.unit, pageW - margin - 20, y, { align: "right" });
    unitTotals[s.unit] = (unitTotals[s.unit] || 0) + s.qty;
    y += 22; pdf.setDrawColor(235); pdf.line(margin, y - 12, pageW - margin, y - 12);
  });

  y += 10; pdf.setFont("helvetica", "bold"); pdf.setFontSize(12);
  pdf.text(`Items: ${items.length}`, margin, y);
  const totalStr = Object.entries(unitTotals).map(([u, n]) => `${n} ${u}`).join(", ");
  pdf.text(`Total: ${totalStr}`, pageW - margin, y, { align: "right" });
  return pdf;
}

function shipmentFileName(prefix = "shipment") {
  const d = new Date(), pad = n => String(n).padStart(2, "0");
  return `${prefix}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.pdf`;
}

async function downloadOrSharePDF(pdf, filename, title, text) {
  const blob = pdf.output("blob");
  const file = new File([blob], filename, { type: "application/pdf" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title, text });
    window.toast("Shared");
  } else { pdf.save(filename); window.toast("Downloaded (sharing not supported)"); }
}

window.downloadShipmentPDF = function () {
  if (!requireAdmin("Shipment")) return;
  if (shipment.length === 0) { window.toast("Shipment is empty"); return; }
  try { buildShipmentPDF(shipment, shipmentMeta).save(shipmentFileName("shipment")); window.toast("PDF downloaded"); }
  catch (e) { console.error(e); window.toast("Failed to generate PDF"); }
};
window.shareShipmentPDF = async function () {
  if (!requireAdmin("Shipment")) return;
  if (shipment.length === 0) { window.toast("Shipment is empty"); return; }
  try {
    const pdf = buildShipmentPDF(shipment, shipmentMeta);
    await downloadOrSharePDF(pdf, shipmentFileName("shipment"), "Shipment Order", "Please review the attached shipment order.");
  } catch (e) { if (e.name !== "AbortError") { console.error(e); window.toast("Share failed"); } }
};
window.markShipped = async function () {
  if (!requireAdmin("Shipment")) return;
  if (shipment.length === 0) { window.toast("Shipment is empty"); return; }
  if (!confirm("Mark this shipment as shipped? Stock will be deducted from the godown and the order moved to history.")) return;
  const shortfall = [];
  shipment.forEach(s => {
    const g = findGodown(s.name);
    const baseQty = g ? toBaseQty(s.qty, s.unit, g) : s.qty;
    const res = deductGodown(s.name, baseQty);
    if (res.shortfall > 0) shortfall.push({ name: s.name, requested: baseQty, deducted: res.deducted });
  });
  const entry = {
    id: uid(), supplier: shipmentMeta.supplier || "",
    date: shipmentMeta.date || new Date().toISOString().slice(0, 10),
    notes: shipmentMeta.notes || "", shippedAt: new Date().toISOString(),
    shortfall, items: shipment.map(s => ({ ...s }))
  };
  shipmentHistory.unshift(entry);
  shipment = []; shipmentMeta = { supplier: "", date: "", notes: "" };
  save(); renderGodown(); renderShipment(); renderHistory(); renderAlerts();
  window.toast(shortfall.length > 0 ? `Shipped with ${shortfall.length} item(s) short on stock` : "Marked as shipped");
};

/* ============================================================
   HISTORY
   ============================================================ */
function renderHistory() {
  if (currentRole === "staff") return;
  const wrap = document.getElementById("historyList");
  const badge = document.getElementById("historyCountBadge");
  const bulk = document.getElementById("historyBulkActions");
  if (!wrap) return;
  if (badge) badge.textContent = String(shipmentHistory.length);
  if (bulk) bulk.style.display = shipmentHistory.length > 0 ? "flex" : "none";
  if (shipmentHistory.length === 0) { wrap.innerHTML = `<div class="empty">No past shipments yet.</div>`; return; }

  wrap.innerHTML = shipmentHistory.map(h => {
    const totalQty = h.items.reduce((sum, s) => sum + s.qty, 0);
    const supplier = h.supplier ? escapeHTML(h.supplier) : "(no supplier)";
    const when = h.date || new Date(h.shippedAt).toLocaleDateString();
    const shortBadge = (h.shortfall && h.shortfall.length > 0) ? ` · <span style="color:var(--danger);font-weight:700;">${h.shortfall.length} short</span>` : "";
    return `<div class="history-entry" data-history="${escapeAttr(h.id)}">
      <div class="h-main">
        <span class="h-supplier">${supplier}</span>
        <span class="h-meta">${escapeHTML(when)} · ${h.items.length} item${h.items.length === 1 ? "" : "s"}${shortBadge}</span>
      </div>
      <div class="h-total">${totalQty} qty</div>
    </div>`;
  }).join("");

  wrap.querySelectorAll("[data-history]").forEach(el => {
    el.addEventListener("click", () => openHistoryModal(el.dataset.history));
  });
}

window.openHistoryModal = function (id) {
  if (!requireAdmin("Shipment history")) return;
  const h = shipmentHistory.find(x => x.id === id);
  if (!h) return;
  activeHistoryId = id;
  document.getElementById("modalTitle").textContent = h.supplier ? `Shipment · ${h.supplier}` : "Shipment";
  const totalQty = h.items.reduce((sum, s) => sum + s.qty, 0);
  const shortBlock = (h.shortfall && h.shortfall.length > 0)
    ? `<h4>Stock shortfall at shipment time</h4>` + h.shortfall.map(x =>
        `<div class="m-line"><span>${escapeHTML(x.name)}</span><span class="m-qty" style="color:var(--danger);">-${x.requested - x.deducted}</span><span class="m-unit">short</span></div>`).join("")
    : "";
  const body = `<h4>Details</h4>
    <div>Date: ${escapeHTML(h.date || new Date(h.shippedAt).toLocaleDateString())}</div>
    <div>Shipped: ${escapeHTML(new Date(h.shippedAt).toLocaleString())}</div>
    ${h.supplier ? `<div>Supplier: ${escapeHTML(h.supplier)}</div>` : ""}
    ${h.notes ? `<div>Notes: ${escapeHTML(h.notes)}</div>` : ""}
    ${shortBlock}
    <h4>Items</h4>
    ${h.items.map(s => `<div class="m-line"><span>${escapeHTML(s.name)}</span><span class="m-qty">${s.qty}</span><span class="m-unit">${escapeHTML(s.unit)}</span></div>`).join("")}
    <div class="m-total"><span>Total</span><span>${totalQty} qty</span></div>`;
  document.getElementById("modalBody").innerHTML = body;
  document.getElementById("historyModal").classList.remove("hidden");
};
window.closeHistoryModal = function () {
  document.getElementById("historyModal").classList.add("hidden");
  activeHistoryId = null;
};
window.downloadHistoryPDF = function () {
  if (!requireAdmin("Shipment history")) return;
  const h = shipmentHistory.find(x => x.id === activeHistoryId);
  if (!h) return;
  try { buildShipmentPDF(h.items, { supplier: h.supplier, date: h.date, notes: h.notes }, { history: true, shippedAt: h.shippedAt }).save(shipmentFileName("shipment-record")); window.toast("PDF downloaded"); }
  catch (e) { console.error(e); window.toast("Failed to generate PDF"); }
};
window.shareHistoryPDF = async function () {
  if (!requireAdmin("Shipment history")) return;
  const h = shipmentHistory.find(x => x.id === activeHistoryId);
  if (!h) return;
  try {
    const pdf = buildShipmentPDF(h.items, { supplier: h.supplier, date: h.date, notes: h.notes }, { history: true, shippedAt: h.shippedAt });
    await downloadOrSharePDF(pdf, shipmentFileName("shipment-record"), "Shipment Record", "Shipment record attached.");
  } catch (e) { if (e.name !== "AbortError") { console.error(e); window.toast("Share failed"); } }
};
window.deleteHistoryEntry = function () {
  if (!requireAdmin("Shipment history")) return;
  const idx = shipmentHistory.findIndex(x => x.id === activeHistoryId);
  if (idx < 0) return;
  if (!confirm("Delete this shipment record? (Godown stock will NOT be restored.)")) return;
  shipmentHistory.splice(idx, 1);
  save(); closeHistoryModal(); renderHistory(); window.toast("Record deleted");
};
window.undoShipment = function () {
  if (!requireAdmin("Shipment history")) return;
  const h = shipmentHistory.find(x => x.id === activeHistoryId);
  if (!h) return;
  if (!confirm(`Undo this shipment?\n\n• Stock will be returned to the godown\n• The history record will be removed\n\nThis cannot be undone.`)) return;
  h.items.forEach(it => {
    const g = findGodown(it.name);
    const baseQty = g ? toBaseQty(it.qty, it.unit, g) : it.qty;
    refundGodown(it.name, baseQty);
  });
  const idx = shipmentHistory.findIndex(x => x.id === activeHistoryId);
  if (idx >= 0) shipmentHistory.splice(idx, 1);
  save(); closeHistoryModal(); renderGodown(); renderHistory(); renderAlerts(); window.toast("Shipment undone — stock restored");
};
window.deleteAllHistory = function () {
  if (!requireAdmin("Shipment history")) return;
  if (shipmentHistory.length === 0) return;
  if (!confirm(`Delete ALL ${shipmentHistory.length} shipment record(s)?\n\nGodown stock will NOT be restored.\nUse "Undo shipment" on each record first if you want stock back.`)) return;
  shipmentHistory = [];
  save(); renderHistory(); window.toast("All history deleted");
};

/* ============================================================
   CUTLERY
   ============================================================ */
function findCutlery(id) { return stock.cutlery.find(c => c.id === id); }
function latestAudit(itemId) { return stock.cutleryHistory.find(h => h.itemId === itemId && h.action === "audit") || null; }
function logCutleryHistory(entry) {
  stock.cutleryHistory.unshift(entry);
  if (stock.cutleryHistory.length > 1000) stock.cutleryHistory.length = 1000;
}
function cutleryThumbHTML(item) {
  if (item.image) {
    return `<img class="cutlery-thumb" src="${escapeAttr(item.image)}" alt="" data-thumb>`;
  }
  return `<div class="cutlery-thumb">🍴</div>`;
}
function attachThumbFallbacks(root) {
  root.querySelectorAll("[data-thumb]").forEach(img => {
    img.addEventListener("error", () => {
      const div = document.createElement("div");
      div.className = "cutlery-thumb"; div.textContent = "🍴";
      img.replaceWith(div);
    });
  });
}

function renderCutleryRegistered() {
  const wrap = document.getElementById("cutleryRegisteredList");
  if (!wrap) return;
  if (currentRole !== "admin") return;
  if (stock.cutlery.length === 0) { wrap.innerHTML = `<div class="empty">No cutlery registered yet. Tap + Add.</div>`; return; }
  const sorted = [...stock.cutlery].sort((a, b) => byName(a.cultural || a.name, b.cultural || b.name));
  wrap.innerHTML = sorted.map(c => {
    const last = latestAudit(c.id);
    const lastLine = last ? `Last audit: ${new Date(last.at).toLocaleString()} · ${last.counted}/${c.qty} ${last.balanced ? "✅" : "⚠️"}` : "Never audited";
    return `<div class="cutlery-row">
      ${cutleryThumbHTML(c)}
      <div class="cutlery-meta">
        <span class="c-name">${escapeHTML(c.cultural || c.name)}</span>
        ${c.cultural && c.name !== c.cultural ? `<span class="c-sub">Item: ${escapeHTML(c.name)}</span>` : ""}
        ${c.brand ? `<span class="c-sub">Brand: ${escapeHTML(c.brand)}</span>` : ""}
        <span class="c-qty">Registered: ${c.qty}</span>
        <span class="c-sub">${escapeHTML(lastLine)}</span>
      </div>
      <div class="cutlery-actions">
        <button class="btn-ghost" style="padding:6px 10px;font-size:12px;" data-editcut="${escapeAttr(c.id)}">⚙</button>
        <button class="btn-ghost" style="padding:6px 10px;font-size:12px;" data-release="${escapeAttr(c.id)}">↩ Release</button>
        <button class="btn-del" title="Delete" data-delcut="${escapeAttr(c.id)}">✕</button>
      </div>
    </div>`;
  }).join("");

  attachThumbFallbacks(wrap);
  wrap.querySelectorAll("[data-editcut]").forEach(b => b.addEventListener("click", () => openCutleryModal(b.dataset.editcut)));
  wrap.querySelectorAll("[data-release]").forEach(b => b.addEventListener("click", () => openReleaseModal(b.dataset.release)));
  wrap.querySelectorAll("[data-delcut]").forEach(b => b.addEventListener("click", () => deleteCutlery(b.dataset.delcut)));
}

function renderCutleryAudit() {
  const wrap = document.getElementById("cutleryAuditList"); if (!wrap) return;
  const clearBtn = document.getElementById("cutlerySearchClear");
  if (clearBtn) clearBtn.classList.toggle("hidden", cutlerySearch === "");
  if (stock.cutlery.length === 0) {
    wrap.innerHTML = `<div class="empty">No cutlery yet.${currentRole === "admin" ? " Register some first." : " Ask an admin to register cutlery."}</div>`;
    return;
  }
  const f = cutlerySearch.toLowerCase();
  const visible = stock.cutlery
    .filter(c => !f || (c.cultural || c.name).toLowerCase().includes(f) || c.name.toLowerCase().includes(f))
    .sort((a, b) => byName(a.cultural || a.name, b.cultural || b.name));
  if (visible.length === 0) { wrap.innerHTML = `<div class="empty">No cutlery matches "<strong>${escapeHTML(cutlerySearch)}</strong>".</div>`; return; }

  const isAdmin = currentRole === "admin";
  wrap.innerHTML = visible.map(c => {
    const last = latestAudit(c.id);
    const counted = last ? last.counted : "";
    const missing = last ? last.missing : "";
    const broken = last ? last.broken : "";
    const damaged = last ? last.damaged : "";
    const rust = last ? last.rust : "";
    return `<div class="audit-row" data-id="${escapeAttr(c.id)}">
      <div class="audit-head">
        ${cutleryThumbHTML(c)}
        <div class="cutlery-meta">
          <span class="c-name">${escapeHTML(c.cultural || c.name)}</span>
          ${c.cultural && c.name !== c.cultural ? `<span class="c-sub">Item: ${escapeHTML(c.name)}</span>` : ""}
          ${c.brand ? `<span class="c-sub">Brand: ${escapeHTML(c.brand)}</span>` : ""}
          ${isAdmin ? `<span class="c-qty">Registered: ${c.qty}</span>` : ""}
        </div>
      </div>
      <div class="audit-fields">
        <label>Counted <input type="number" min="0" step="1" inputmode="numeric" data-f="counted" value="${counted}"></label>
        <label>Missing <input type="number" min="0" step="1" inputmode="numeric" data-f="missing" value="${missing}"></label>
        <label>Broken  <input type="number" min="0" step="1" inputmode="numeric" data-f="broken"  value="${broken}"></label>
        <label>Damaged <input type="number" min="0" step="1" inputmode="numeric" data-f="damaged" value="${damaged}"></label>
        <label>Rust    <input type="number" min="0" step="1" inputmode="numeric" data-f="rust"    value="${rust}"></label>
      </div>
      <div class="audit-foot">
        <span class="audit-balance" data-balance></span>
        <button class="audit-save" data-saveaudit disabled>Save count</button>
      </div>
    </div>`;
  }).join("");

  attachThumbFallbacks(wrap);
  wrap.querySelectorAll(".audit-row").forEach(row => {
    const id = row.dataset.id;
    row.querySelectorAll("input[data-f]").forEach(inp => inp.addEventListener("input", () => recalcAudit(id)));
    row.querySelector("[data-saveaudit]").addEventListener("click", () => saveCutleryAudit(id));
  });
  stock.cutlery.forEach(c => recalcAudit(c.id));
}

window.recalcAudit = function (id) {
  const c = findCutlery(id);
  const row = document.querySelector(`.audit-row[data-id="${CSS.escape(id)}"]`);
  if (!c || !row) return;
  const val = f => Math.max(0, Math.floor(Number(row.querySelector(`[data-f="${f}"]`).value) || 0));
  const counted = val("counted"), missing = val("missing"), broken = val("broken"), damaged = val("damaged"), rust = val("rust");
  const sum = counted + missing + broken + damaged + rust;
  const diff = c.qty - sum;
  const balEl = row.querySelector("[data-balance]");
  const saveEl = row.querySelector("[data-saveaudit]");
  const anyEntered = counted || missing || broken || damaged || rust;
  if (!anyEntered) { balEl.textContent = ""; balEl.className = "audit-balance"; saveEl.disabled = true; return; }
  if (diff === 0) { balEl.textContent = "✅ balanced"; balEl.className = "audit-balance ok"; saveEl.disabled = false; }
  else if (diff > 0) { balEl.textContent = currentRole === "admin" ? `⚠️ ${diff} unaccounted` : `⚠️ Counts don't match registered quantity`; balEl.className = "audit-balance bad"; saveEl.disabled = true; }
  else { balEl.textContent = currentRole === "admin" ? `⚠️ over by ${Math.abs(diff)}` : `⚠️ Counts exceed registered quantity`; balEl.className = "audit-balance bad"; saveEl.disabled = true; }
};

window.saveCutleryAudit = function (id) {
  const c = findCutlery(id);
  const row = document.querySelector(`.audit-row[data-id="${CSS.escape(id)}"]`);
  if (!c || !row) return;
  const val = f => Math.max(0, Math.floor(Number(row.querySelector(`[data-f="${f}"]`).value) || 0));
  const counted = val("counted"), missing = val("missing"), broken = val("broken"), damaged = val("damaged"), rust = val("rust");
  const sum = counted + missing + broken + damaged + rust;
  if (sum !== c.qty) { window.toast("Counts don't balance — fix before saving"); return; }
  logCutleryHistory({
    id: uid(), itemId: c.id, itemName: c.name, itemCultural: c.cultural,
    action: "audit", counted, missing, broken, damaged, rust,
    registeredAtTime: c.qty, unaccounted: 0, balanced: true,
    at: new Date().toISOString(), by: currentRole === "staff" ? "staff" : "admin"
  });
  save(); renderCutleryAudit(); renderCutleryHistory(); renderCutleryRegistered();
  window.toast(`✅ Audit saved for "${c.cultural || c.name}"`);
};

window.onCutlerySearch = function (v) { cutlerySearch = String(v || "").trim(); renderCutleryAudit(); };
window.clearCutlerySearch = function () {
  cutlerySearch = "";
  const el = document.getElementById("cutlerySearch");
  if (el) { el.value = ""; el.focus(); }
  renderCutleryAudit();
};

window.openCutleryModal = function (id) {
  if (!requireAdmin("Cutlery edit")) return;
  cutleryEditingId = id || null;
  const isEdit = !!id;
  document.getElementById("cutleryModalTitle").textContent = isEdit ? "Edit cutlery" : "Add cutlery";
  document.getElementById("cutleryModalError").textContent = "";
  const urlEl = document.getElementById("cutleryImageUrl");
  const fileEl = document.getElementById("cutleryImageFile");
  const clearEl = document.getElementById("cutleryImageClear");
  const nameEl = document.getElementById("cutleryName");
  const brandEl = document.getElementById("cutleryBrand");
  const qtyEl = document.getElementById("cutleryQty");
  if (isEdit) {
    const c = findCutlery(id);
    urlEl.value = c.image || "";
    nameEl.value = c.cultural || c.name;
    brandEl.value = c.brand || "";
    qtyEl.value = c.qty;
  } else { urlEl.value = ""; nameEl.value = ""; brandEl.value = ""; qtyEl.value = ""; }
  if (fileEl) fileEl.value = "";
  previewCutleryImage(urlEl.value);
  if (clearEl) clearEl.classList.toggle("hidden", !urlEl.value);
  document.getElementById("cutleryModal").classList.remove("hidden");
  nameEl.focus();
};
window.closeCutleryModal = function () {
  document.getElementById("cutleryModal").classList.add("hidden");
  cutleryEditingId = null;
};
window.previewCutleryImage = function (url) {
  const wrap = document.getElementById("cutleryImagePreview"); if (!wrap) return;
  const u = String(url || "").trim();
  if (!u) { wrap.innerHTML = ""; return; }
  wrap.innerHTML = `<img src="${escapeAttr(u)}" alt="" style="max-height:140px;border-radius:10px;border:1px solid var(--border);" data-thumb>`;
  attachThumbFallbacks(wrap);
};
window.onCutleryImagePicked = function (input) {
  const file = input.files && input.files[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) { window.toast("Pick an image file"); return; }
  if (file.size > 5 * 1024 * 1024) { window.toast("Image must be under 5 MB"); return; }
  const reader = new FileReader();
  reader.onload = e => {
    const wrap = document.getElementById("cutleryImagePreview");
    wrap.innerHTML = `<img src="${escapeAttr(e.target.result)}" alt="" style="max-height:140px;border-radius:10px;border:1px solid var(--border);">`;
    const clearEl = document.getElementById("cutleryImageClear");
    if (clearEl) clearEl.classList.remove("hidden");
  };
  reader.readAsDataURL(file);
};
window.clearCutleryImage = function () {
  const urlEl = document.getElementById("cutleryImageUrl");
  const fileEl = document.getElementById("cutleryImageFile");
  if (urlEl) urlEl.value = "";
  if (fileEl) fileEl.value = "";
  const wrap = document.getElementById("cutleryImagePreview");
  if (wrap) wrap.innerHTML = "";
  const clearEl = document.getElementById("cutleryImageClear");
  if (clearEl) clearEl.classList.add("hidden");
};

async function uploadCutleryImage(file) {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `cutlery/${uid()}.${ext || "jpg"}`;
  const sref = storageRef(storage, path);
  await uploadBytes(sref, file, { contentType: file.type });
  return await getDownloadURL(sref);
}

window.saveCutlery = async function () {
  if (!requireAdmin("Cutlery edit")) return;
  const urlEl = document.getElementById("cutleryImageUrl");
  const fileEl = document.getElementById("cutleryImageFile");
  const nameEl = document.getElementById("cutleryName");
  const brandEl = document.getElementById("cutleryBrand");
  const qtyEl = document.getElementById("cutleryQty");
  const errEl = document.getElementById("cutleryModalError");
  const name = nameEl.value.trim();
  const brand = brandEl.value.trim();
  let image = urlEl.value.trim();
  const qty = Number(qtyEl.value);
  if (!name) { errEl.textContent = "Cultural name is required"; return; }
  if (!Number.isFinite(qty) || qty < 0 || !Number.isInteger(qty)) { errEl.textContent = "Quantity must be a whole number ≥ 0"; return; }
  const picked = fileEl.files && fileEl.files[0];
  if (picked) {
    errEl.textContent = "Uploading image…";
    try { image = await uploadCutleryImage(picked); }
    catch (e) { console.error("Upload failed:", e); errEl.textContent = "Image upload failed — check connection and try again"; return; }
  }
  errEl.textContent = "";
  const now = new Date().toISOString();
  if (cutleryEditingId) {
    const c = findCutlery(cutleryEditingId); if (!c) return;
    c.name = name; c.cultural = name; c.brand = brand; c.qty = qty; c.image = image; c.updatedAt = now;
    logCutleryHistory({ id: uid(), itemId: c.id, itemName: c.name, itemCultural: c.cultural, action: "edit", counted: 0, missing: 0, broken: 0, damaged: 0, rust: 0, registeredAtTime: c.qty, unaccounted: 0, balanced: true, at: now, by: currentRole === "staff" ? "staff" : "admin" });
    window.toast(`"${c.cultural || c.name}" updated`);
  } else {
    if (stock.cutlery.some(c => nameKey(c.cultural || c.name) === nameKey(name))) { errEl.textContent = `"${name}" already registered`; return; }
    const item = { id: uid(), name, cultural: name, brand, qty, image, createdAt: now, updatedAt: now };
    stock.cutlery.push(item);
    logCutleryHistory({ id: uid(), itemId: item.id, itemName: item.name, itemCultural: item.cultural, action: "register", counted: 0, missing: 0, broken: 0, damaged: 0, rust: 0, registeredAtTime: item.qty, unaccounted: 0, balanced: true, at: now, by: currentRole === "staff" ? "staff" : "admin" });
    window.toast(`"${item.cultural || item.name}" registered`);
  }
  save(); closeCutleryModal();
  renderCutleryRegistered(); renderCutleryAudit(); renderCutleryHistory();
};

window.deleteCutlery = function (id) {
  if (!requireAdmin("Cutlery delete")) return;
  const c = findCutlery(id); if (!c) return;
  if (!confirm(`Delete "${c.cultural || c.name}" from cutlery?\n\nPast audit history is kept.`)) return;
  logCutleryHistory({ id: uid(), itemId: c.id, itemName: c.name, itemCultural: c.cultural, action: "delete", counted: 0, missing: 0, broken: 0, damaged: 0, rust: 0, registeredAtTime: c.qty, unaccounted: 0, balanced: true, at: new Date().toISOString(), by: currentRole === "staff" ? "staff" : "admin" });
  stock.cutlery = stock.cutlery.filter(x => x.id !== id);
  save(); renderCutleryRegistered(); renderCutleryAudit(); renderCutleryHistory();
  window.toast(`"${c.cultural || c.name}" deleted`);
};

/* ============================================================
   CUTLERY: RELEASE
   ============================================================ */
window.openReleaseModal = function (id) {
  if (!requireAdmin("Release cutlery")) return;
  const c = findCutlery(id); if (!c) return;
  if (c.qty <= 0) { window.toast("Nothing to release — registered qty is 0"); return; }
  releaseEditingId = id;
  document.getElementById("releaseModalTitle").textContent = `Release "${c.cultural || c.name}"`;
  document.getElementById("releaseSummary").textContent = `Currently registered: ${c.qty}. Released items are removed from registered stock (not audit).`;
  document.getElementById("releaseAmount").value = "";
  document.getElementById("releaseReason").value = "";
  document.getElementById("releaseModalError").textContent = "";
  document.getElementById("releaseModal").classList.remove("hidden");
  document.getElementById("releaseAmount").focus();
};
window.closeReleaseModal = function () {
  document.getElementById("releaseModal").classList.add("hidden");
  releaseEditingId = null;
};
window.confirmRelease = function () {
  if (!requireAdmin("Release cutlery")) return;
  const c = findCutlery(releaseEditingId); if (!c) return;
  const amountEl = document.getElementById("releaseAmount");
  const reasonEl = document.getElementById("releaseReason");
  const errEl = document.getElementById("releaseModalError");
  const amount = Number(amountEl.value);
  const reason = reasonEl.value.trim();
  if (!Number.isFinite(amount) || amount < 1 || !Number.isInteger(amount)) { errEl.textContent = "Enter a whole number ≥ 1"; return; }
  if (amount > c.qty) { errEl.textContent = `Cannot release more than registered (${c.qty})`; return; }
  errEl.textContent = "";
  c.qty -= amount;
  c.updatedAt = new Date().toISOString();
  logCutleryHistory({
    id: uid(), itemId: c.id, itemName: c.name, itemCultural: c.cultural,
    action: "release", counted: 0, missing: 0, broken: 0, damaged: 0, rust: 0,
    registeredAtTime: c.qty, delta: -amount, reason,
    unaccounted: 0, balanced: true,
    at: new Date().toISOString(),
    by: currentRole === "staff" ? "staff" : "admin"
  });
  save(); closeReleaseModal();
  renderCutleryRegistered(); renderCutleryAudit(); renderCutleryHistory();
  window.toast(`Released ${amount} × "${c.cultural || c.name}"`);
};

/* ============================================================
   CUTLERY HISTORY
   ============================================================ */
function cutleryMonthKey(iso) { const d = new Date(iso); if (isNaN(d)) return ""; return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; }
function cutleryMonthLabel(iso) { const d = new Date(iso); if (isNaN(d)) return ""; return d.toLocaleString(undefined, { month: "long", year: "numeric" }); }

window.renderCutleryHistory = function () {
  const wrap = document.getElementById("cutleryHistoryList");
  const badge = document.getElementById("cutleryHistoryBadge");
  const filterEl = document.getElementById("cutleryHistoryFilter");
  const monthEl = document.getElementById("cutleryHistoryMonth");
  if (!wrap) return;

  if (filterEl) {
    const current = filterEl.value;
    filterEl.innerHTML = `<option value="">All items</option>` +
      [...stock.cutlery].sort((a, b) => byName(a.cultural || a.name, b.cultural || b.name))
        .map(c => `<option value="${escapeAttr(c.id)}" ${current === c.id ? "selected" : ""}>${escapeHTML(c.cultural || c.name)}</option>`).join("");
  }
  if (monthEl) {
    const current = cutleryMonthFilter;
    const monthsSeen = new Map();
    stock.cutleryHistory.forEach(h => { const k = cutleryMonthKey(h.at); if (k && !monthsSeen.has(k)) monthsSeen.set(k, cutleryMonthLabel(h.at)); });
    const keys = [...monthsSeen.keys()].sort().reverse();
    monthEl.innerHTML = `<option value="">All months</option>` + keys.map(k => `<option value="${k}" ${current === k ? "selected" : ""}>${monthsSeen.get(k)}</option>`).join("");
    if (current && !monthsSeen.has(current)) { cutleryMonthFilter = ""; monthEl.value = ""; }
  }

  const filterId = filterEl ? filterEl.value : "";
  let visible = stock.cutleryHistory;
  if (filterId) visible = visible.filter(h => h.itemId === filterId);
  if (cutleryMonthFilter) visible = visible.filter(h => cutleryMonthKey(h.at) === cutleryMonthFilter);

  if (badge) badge.textContent = String(visible.length);

  const delFilteredBtn = document.getElementById("cutleryHistoryDeleteFiltered");
  if (delFilteredBtn) delFilteredBtn.disabled = visible.length === 0;

  if (visible.length === 0) {
    wrap.innerHTML = `<div class="empty">No history${cutleryMonthFilter ? " for the selected month" : ""}${filterId ? " for this item" : ""}.</div>`;
    return;
  }

  const groups = new Map();
  visible.forEach(h => { const k = cutleryMonthKey(h.at) || "unknown"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(h); });
  const groupKeys = [...groups.keys()].sort().reverse();

  wrap.innerHTML = groupKeys.map(k => {
    const entries = groups.get(k);
    const monthName = k === "unknown" ? "Unknown date" : cutleryMonthLabel(entries[0].at);
    const rows = entries.map(h => {
      const when = new Date(h.at).toLocaleString(undefined, {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit"
      });
      let body;
      if (h.action === "audit") {
        body = `Counted ${h.counted} · Missing ${h.missing} · Broken ${h.broken} · Damaged ${h.damaged} · Rust ${h.rust} · ` +
          (h.balanced ? `<span class="hl-ok">✅ balanced</span>` : `<span class="hl-bad">⚠️ ${h.unaccounted} unaccounted</span>`);
      } else if (h.action === "register") {
        body = `Registered with quantity ${h.registeredAtTime}`;
      } else if (h.action === "edit") {
        body = `Edited · Registered now ${h.registeredAtTime}`;
      } else if (h.action === "release") {
        body = `Released ${Math.abs(h.delta)} · Registered now ${h.registeredAtTime}${h.reason ? ` · Reason: ${escapeHTML(h.reason)}` : ""}`;
      } else {
        body = `Deleted (last registered ${h.registeredAtTime})`;
      }
      const canDelete = currentRole === "admin";
      return `
        <div class="history-log-entry" data-histid="${escapeAttr(h.id)}">
          <div class="hl-head">
            <span class="hl-title">${escapeHTML(h.itemCultural || h.itemName)} · ${h.action}</span>
            <span class="hl-when">${escapeHTML(when)} · by ${h.by}</span>
          </div>
          <div class="hl-body">${body}</div>
          ${canDelete ? `<button class="hl-delete" title="Delete this entry" aria-label="Delete this entry" data-delhist="${escapeAttr(h.id)}">✕</button>` : ""}
        </div>`;
    }).join("");
    return `
      <div class="history-month-group">
        <div class="history-month-head">${escapeHTML(monthName)} <span class="badge">${entries.length}</span></div>
        ${rows}
      </div>`;
  }).join("");

  wrap.querySelectorAll("[data-delhist]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteCutleryHistoryEntry(btn.dataset.delhist);
    });
  });
};

window.onCutleryMonthChange = function (value) { cutleryMonthFilter = String(value || ""); window.renderCutleryHistory(); };

window.deleteCutleryHistoryEntry = function (id) {
  if (!requireAdmin("Delete history entry")) return;
  const entry = stock.cutleryHistory.find(h => h.id === id);
  if (!entry) return;
  const label = entry.itemCultural || entry.itemName || "this entry";
  const when = new Date(entry.at).toLocaleString();
  if (!confirm(`Delete this history entry?\n\n${label} · ${entry.action}\n${when}\n\nThis cannot be undone.`)) return;
  stock.cutleryHistory = stock.cutleryHistory.filter(h => h.id !== id);
  save();
  window.renderCutleryHistory();
  renderCutleryRegistered();
  window.toast("History entry deleted");
};

window.deleteFilteredCutleryHistory = function () {
  if (!requireAdmin("Delete history")) return;
  const filterEl = document.getElementById("cutleryHistoryFilter");
  const filterId = filterEl ? filterEl.value : "";
  const filterMonth = cutleryMonthFilter;

  let visible = stock.cutleryHistory;
  if (filterId) visible = visible.filter(h => h.itemId === filterId);
  if (filterMonth) visible = visible.filter(h => cutleryMonthKey(h.at) === filterMonth);

  if (visible.length === 0) { window.toast("Nothing to delete with the current filter"); return; }
  if (visible.length === stock.cutleryHistory.length) {
    if (!confirm(`Delete ALL ${visible.length} history entr${visible.length === 1 ? "y" : "ies"}?\n\nThis cannot be undone.`)) return;
  } else {
    const parts = [];
    if (filterId) {
      const c = findCutlery(filterId);
      parts.push(`item: "${c ? (c.cultural || c.name) : "unknown"}"`);
    }
    if (filterMonth) parts.push(`month: ${filterMonth}`);
    if (!parts.length) parts.push("the current filter");
    if (!confirm(`Delete ${visible.length} matching entr${visible.length === 1 ? "y" : "ies"} (${parts.join(" · ")})?\n\nThis cannot be undone.`)) return;
  }

  const toRemove = new Set(visible.map(h => h.id));
  stock.cutleryHistory = stock.cutleryHistory.filter(h => !toRemove.has(h.id));
  save();
  window.renderCutleryHistory();
  renderCutleryRegistered();
  window.toast(`Deleted ${toRemove.size} history entr${toRemove.size === 1 ? "y" : "ies"}`);
};

function renderCutlery() { renderCutleryRegistered(); renderCutleryAudit(); window.renderCutleryHistory(); }

/* ============================================================
   FOOD MENU
   ============================================================ */
const MENU_MEALS = [
  { key: "breakfast",  label: "Breakfast"  },
  { key: "lunch",      label: "Lunch"      },
  { key: "eveningTea", label: "Evening Tea"},
  { key: "dinner",     label: "Dinner"     }
];

function ensureMenuShape() {
  if (!stock.menu || typeof stock.menu !== "object") stock.menu = {};
  weekdays.forEach(d => {
    if (!stock.menu[d] || typeof stock.menu[d] !== "object") stock.menu[d] = {};
    MENU_MEALS.forEach(m => {
      if (!Array.isArray(stock.menu[d][m.key])) stock.menu[d][m.key] = [];
    });
  });
}

window.changeMenuDay = function (day) {
  menuDay = day;
  renderMenu();
};

function renderMenu() {
  const wrap = document.getElementById("menuList");
  const dayWrap = document.getElementById("menuDays");
  const dayBadge = document.getElementById("menuDayBadge");
  if (!wrap) return;
  ensureMenuShape();

  const isAdmin = currentRole === "admin";

  if (dayBadge) dayBadge.textContent = menuDay;

  if (dayWrap) {
    dayWrap.innerHTML = weekdays.map(d => {
      const total = MENU_MEALS.reduce((s, m) => s + (stock.menu[d]?.[m.key]?.length || 0), 0);
      return `<button class="day ${d === menuDay ? "active" : ""}" data-menuday="${escapeAttr(d)}" aria-pressed="${d === menuDay}">
        <span class="dow">${d.slice(0,3)}</span>
        ${total > 0 ? `<span class="dot" title="${total} dish(es)"></span>` : ""}
      </button>`;
    }).join("");
    dayWrap.querySelectorAll("[data-menuday]").forEach(b =>
      b.addEventListener("click", () => window.changeMenuDay(b.dataset.menuday))
    );
  }

  const dayMenu = stock.menu[menuDay];

  wrap.innerHTML = MENU_MEALS.map(meal => {
    const dishes = dayMenu[meal.key] || [];
    const openKey = `${menuDay}::${meal.key}`;
    const isOpen = menuOpenMeals.has(openKey);
    const rows = dishes.length === 0
      ? `<div class="menu-empty">No dishes yet${isAdmin ? " — tap + Add" : ""}.</div>`
      : dishes.map(x => `
          <div class="menu-dish-row" data-dishid="${escapeAttr(x.id)}">
            <span class="menu-dish-name">${escapeHTML(x.dish)}</span>
            ${isAdmin ? `
              <div class="menu-dish-actions">
                <button class="btn-ghost" title="Edit" data-menuedit="${escapeAttr(x.id)}" data-meal="${meal.key}">⚙</button>
                <button class="btn-del" title="Delete" data-menudel="${escapeAttr(x.id)}" data-meal="${meal.key}">✕</button>
              </div>` : ""}
          </div>`).join("");

    return `<div class="menu-meal-card ${isOpen ? "open" : ""}" data-meal="${meal.key}">
      <div class="menu-meal-head" data-menutoggle="${meal.key}">
        <span class="menu-meal-title">${meal.label}<span class="menu-meal-count">${dishes.length}</span></span>
        ${isAdmin ? `<button class="menu-add-btn" data-menuadd="${meal.key}">+ Add dish</button>` : ""}
      </div>
      <div class="menu-dish-list">${rows}</div>
    </div>`;
  }).join("");

  wrap.querySelectorAll("[data-menutoggle]").forEach(head => {
    head.addEventListener("click", (e) => {
      if (e.target.closest("[data-menuadd]")) return;
      const key = `${menuDay}::${head.dataset.menutoggle}`;
      if (menuOpenMeals.has(key)) menuOpenMeals.delete(key);
      else menuOpenMeals.add(key);
      renderMenu();
    });
  });

  if (isAdmin) {
    wrap.querySelectorAll("[data-menuadd]").forEach(b =>
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        openMenuDishModal(null, b.dataset.menuadd);
      })
    );
    wrap.querySelectorAll("[data-menuedit]").forEach(b =>
      b.addEventListener("click", () => openMenuDishModal(b.dataset.menuedit, b.dataset.meal))
    );
    wrap.querySelectorAll("[data-menudel]").forEach(b =>
      b.addEventListener("click", () => deleteMenuDish(b.dataset.meal, b.dataset.menudel))
    );
  }
}

window.openMenuDishModal = function (id, mealKey) {
  if (!requireAdmin("Menu edit")) return;
  ensureMenuShape();
  menuEditingId = id || null;
  menuEditingMeal = mealKey;
  const arr = stock.menu[menuDay][mealKey];
  const existing = id ? arr.find(x => x.id === id) : null;

  document.getElementById("menuDishModalTitle").textContent =
    existing ? "Edit dish" : `Add dish · ${MENU_MEALS.find(m => m.key === mealKey)?.label || ""}`;
  document.getElementById("menuDishModalError").textContent = "";
  const input = document.getElementById("menuDishName");
  input.value = existing ? existing.dish : "";
  document.getElementById("menuDishModal").classList.remove("hidden");
  input.focus();
};

window.closeMenuDishModal = function () {
  document.getElementById("menuDishModal").classList.add("hidden");
  menuEditingId = null;
  menuEditingMeal = null;
};

window.saveMenuDish = function () {
  if (!requireAdmin("Menu edit")) return;
  ensureMenuShape();
  const input = document.getElementById("menuDishName");
  const errEl = document.getElementById("menuDishModalError");
  const dish = input.value.trim();
  if (!dish) { errEl.textContent = "Dish name is required"; return; }
  if (dish.length > 80) { errEl.textContent = "Dish name too long (max 80)"; return; }

  const arr = stock.menu[menuDay][menuEditingMeal];

  if (menuEditingId) {
    const item = arr.find(x => x.id === menuEditingId);
    if (!item) { errEl.textContent = "Dish no longer exists"; return; }
    item.dish = dish;
    window.toast(`"${dish}" updated`);
  } else {
    if (arr.some(x => nameKey(x.dish) === nameKey(dish))) {
      errEl.textContent = `"${dish}" already in this meal`;
      return;
    }
    arr.push({ id: uid(), dish });
    window.toast(`"${dish}" added to ${MENU_MEALS.find(m => m.key === menuEditingMeal)?.label || ""}`);
  }
  menuOpenMeals.add(`${menuDay}::${menuEditingMeal}`);
  save();
  window.closeMenuDishModal();
  renderMenu();
};

window.deleteMenuDish = function (mealKey, id) {
  if (!requireAdmin("Menu delete")) return;
  ensureMenuShape();
  const arr = stock.menu[menuDay][mealKey];
  const item = arr.find(x => x.id === id);
  if (!item) return;
  if (!confirm(`Delete "${item.dish}" from ${MENU_MEALS.find(m => m.key === mealKey)?.label || ""}?`)) return;
  stock.menu[menuDay][mealKey] = arr.filter(x => x.id !== id);
  save();
  renderMenu();
  window.toast(`"${item.dish}" removed`);
};

/* ============================================================
   HOME + ROSTER + SETTINGS
   ============================================================ */
function ensureRosterShape() {
  if (!stock.roster || typeof stock.roster !== "object") stock.roster = {};
  let seeded = false;
  weekdays.forEach(d => {
    if (!stock.roster[d] || !Array.isArray(stock.roster[d].slots)) {
      stock.roster[d] = { slots: [] };
    }
    if (stock.roster[d].slots.length === 0) {
      stock.roster[d].slots = ROSTER_SLOTS.map(label => ({
        id: uid(), label, person: ""
      }));
      seeded = true;
    }
  });
  if (!Array.isArray(stock.people) || stock.people.length === 0) {
    stock.people = [...DEFAULT_PEOPLE];
  } else {
    DEFAULT_PEOPLE.forEach(p => {
      if (!stock.people.some(x => nameKey(x) === nameKey(p))) stock.people.push(p);
    });
  }
  if (!stock.rosterDays || typeof stock.rosterDays !== "object") stock.rosterDays = {};
  if (!Array.isArray(stock.rosterHistory)) stock.rosterHistory = [];
  if (!stock.homeSettings) stock.homeSettings = { showMenu: true, showRoster: true, allowStaffSwap: true };
  if (seeded) save();
}

function templateSlots(day) {
  ensureRosterShape();
  return stock.roster[day]?.slots || [];
}

function dateKey(d = new Date()) {
  const pad = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function weekdayOfDate(d = new Date()) { return weekdays[d.getDay()]; }

function cloneSlots(slots) {
  return (slots || []).map(s => ({ id: uid(), label: s.label, person: s.person }));
}

function logRosterHistory(entry) {
  ensureRosterShape();
  stock.rosterHistory.unshift({
    id: uid(),
    at: new Date().toISOString(),
    by: currentRole === "staff" ? "staff" : "admin",
    ...entry
  });
  if (stock.rosterHistory.length > 2000) stock.rosterHistory.length = 2000;
}

/* ---- Home roster: display + tap-to-assign for today (admin) + drag-to-swap ---- */
window.renderHome = function () {
  ensureRosterShape();
  ensureMenuShape();
  const now = new Date();
  const todayKey = dateKey(now);
  const today = weekdayOfDate(now);

  const menuCard = document.getElementById("homeMenuCard");
  if (menuCard) menuCard.style.display = stock.homeSettings.showMenu ? "" : "none";
  const menuBadge = document.getElementById("homeMenuDayBadge");
  if (menuBadge) menuBadge.textContent = today;
  const menuList = document.getElementById("homeMenuList");
  if (menuList && stock.homeSettings.showMenu) {
    const dayMenu = stock.menu?.[today] || {};
    menuList.innerHTML = MENU_MEALS.map(meal => {
      const dishes = dayMenu[meal.key] || [];
      const rows = dishes.length === 0
        ? `<div class="menu-empty">No dishes</div>`
        : dishes.map(x => `<div class="menu-dish-row"><span class="menu-dish-name">${escapeHTML(x.dish)}</span></div>`).join("");
      return `<div class="menu-meal-card open">
        <div class="menu-meal-head"><span class="menu-meal-title">${meal.label}<span class="menu-meal-count">${dishes.length}</span></span></div>
        <div class="menu-dish-list">${rows}</div>
      </div>`;
    }).join("");
  }

  const rosterCard = document.getElementById("homeRosterCard");
  if (rosterCard) rosterCard.style.display = stock.homeSettings.showRoster ? "" : "none";
  const rosterBadge = document.getElementById("homeRosterDayBadge");
  if (rosterBadge) rosterBadge.textContent = today;
  const hint = document.getElementById("homeRosterHint");
  const canDrag = stock.homeSettings.allowStaffSwap && (currentRole === "admin" || currentRole === "staff");
  const canTapAssign = currentRole === "admin";
  const hasOverride = !!stock.rosterDays[todayKey];
  if (hint) {
    const parts = [];
    if (canTapAssign) parts.push("Tap a slot to assign a person for today.");
    if (canDrag) parts.push("Drag a name onto another slot to swap duties (only today changes).");
    if (!canDrag && !canTapAssign) parts.push("Duty swaps are disabled in Settings.");
    if (hasOverride) parts.push("Today uses a custom roster.");
    hint.textContent = parts.join(" ");
  }

  const rosterList = document.getElementById("homeRosterList");
  if (rosterList && stock.homeSettings.showRoster) {
    const slots = stock.rosterDays[todayKey]
      ? stock.rosterDays[todayKey].slots
      : templateSlots(today);
    if (slots.length === 0) {
      rosterList.innerHTML = `<div class="empty">No duty slots for ${today}.${currentRole === "admin" ? " Add them in Settings." : ""}</div>`;
    } else {
      rosterList.innerHTML = slots.map(s => `
        <div class="roster-slot" data-slotid="${escapeAttr(s.id)}" data-draggable="${canDrag ? "true" : "false"}">
          <span class="rs-label">${escapeHTML(s.label)}</span>
          <span class="rs-person ${s.person ? "" : "rs-empty"}">
            ${escapeHTML(s.person || "— unassigned —")}
            ${canTapAssign ? `<span class="rs-edit-hint">tap to edit</span>` : ""}
          </span>
        </div>`).join("");

      if (canDrag) wireRosterDrag(rosterList);

      if (canTapAssign) {
        rosterList.querySelectorAll(".roster-slot").forEach(el => {
          el.classList.add("tap-edit");
          el.addEventListener("click", () => openHomeAssignModal(el.dataset.slotid));
        });
      }
    }
  }
};

window.openHomeAssignModal = function (slotId) {
  if (!requireAdmin("Assign person")) return;
  const now = new Date();
  const todayKey = dateKey(now);
  const today = weekdayOfDate(now);

  if (!stock.rosterDays[todayKey]) {
    const tpl = templateSlots(today);
    stock.rosterDays[todayKey] = { slots: cloneSlots(tpl) };
  }
  const slots = stock.rosterDays[todayKey].slots;
  const sl = slots.find(s => s.id === slotId);
  if (!sl) return;

  const people = stock.people || DEFAULT_PEOPLE;
  const current = sl.person || "";
  const promptMsg = `Assign person for "${sl.label}" (today only)\n\nCurrent: ${current || "— unassigned —"}\nAvailable: ${people.join(", ")}\n\nType a name (pick from list or enter new). Leave blank to unassign.`;
  const input = prompt(promptMsg, current);
  if (input === null) return;
  const val = input.trim().slice(0, 60);

  sl.person = val;
  if (val && !(stock.people || []).some(p => nameKey(p) === nameKey(val))) {
    stock.people = [...(stock.people || []), val];
  }
  logRosterHistory({
    type: "edit", dateKey: todayKey, weekday: today,
    label: sl.label, person: val, note: "home-assign"
  });
  save();
  window.renderHome();
  window.toast(val ? `"${sl.label}" → ${val} (today only)` : `"${sl.label}" unassigned (today only)`);
};

function wireRosterDrag(root) {
  root.querySelectorAll(".roster-slot").forEach(el => {
    el.setAttribute("draggable", "true");
    el.addEventListener("dragstart", e => {
      dragSourceSlotId = el.dataset.slotid;
      el.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
      try { e.dataTransfer.setData("text/plain", el.dataset.slotid); } catch (_) {}
    });
    el.addEventListener("dragend", () => {
      el.classList.remove("dragging");
      root.querySelectorAll(".drop-target").forEach(x => x.classList.remove("drop-target"));
      dragSourceSlotId = null;
    });
    el.addEventListener("dragover", e => {
      if (!dragSourceSlotId || el.dataset.slotid === dragSourceSlotId) return;
      e.preventDefault();
      el.classList.add("drop-target");
    });
    el.addEventListener("dragleave", () => el.classList.remove("drop-target"));
    el.addEventListener("drop", e => {
      e.preventDefault();
      el.classList.remove("drop-target");
      const targetId = el.dataset.slotid;
      if (dragSourceSlotId && targetId && dragSourceSlotId !== targetId) {
        swapRosterSlots(dragSourceSlotId, targetId);
      }
    });
  });
}

function swapRosterSlots(idA, idB) {
  const now = new Date();
  const todayKey = dateKey(now);
  const today = weekdayOfDate(now);
  const isOverride = !!stock.rosterDays[todayKey];

  if (!isOverride) {
    const tpl = templateSlots(today);
    const idxA = tpl.findIndex(s => s.id === idA);
    const idxB = tpl.findIndex(s => s.id === idB);
    if (idxA < 0 || idxB < 0) { window.renderHome(); return; }
    stock.rosterDays[todayKey] = { slots: cloneSlots(tpl) };
    const cloned = stock.rosterDays[todayKey].slots;
    const a = cloned[idxA], b = cloned[idxB];
    if (!a || !b) return;
    const beforeA = a.person, beforeB = b.person;
    a.person = beforeB; b.person = beforeA;
    logRosterHistory({
      type: "swap", dateKey: todayKey, weekday: today,
      fromLabel: a.label, fromPerson: beforeA,
      toLabel: b.label, toPerson: beforeB
    });
    save(); window.renderHome();
    window.toast(`Swapped ${a.label} ↔ ${b.label} (today only)`);
    return;
  }

  const slots = stock.rosterDays[todayKey].slots;
  const a = slots.find(s => s.id === idA);
  const b = slots.find(s => s.id === idB);
  if (!a || !b) return;
  const beforeA = a.person, beforeB = b.person;
  a.person = beforeB; b.person = beforeA;
  logRosterHistory({
    type: "swap", dateKey: todayKey, weekday: today,
    fromLabel: a.label, fromPerson: beforeA,
    toLabel: b.label, toPerson: beforeB
  });
  save(); window.renderHome();
  window.toast(`Swapped ${a.label} ↔ ${b.label} (today only)`);
}

window.saveHomeSettings = function () {
  if (!requireAdmin("Home settings")) return;
  ensureRosterShape();
  const m = document.getElementById("setShowMenu");
  const r = document.getElementById("setShowRoster");
  const s = document.getElementById("setAllowStaffSwap");
  stock.homeSettings = {
    showMenu: !!(m && m.checked),
    showRoster: !!(r && r.checked),
    allowStaffSwap: !!(s && s.checked)
  };
  save();
  window.renderHome();
  window.toast("Home settings saved");
};

window.changeSettingsRosterDay = function (day) {
  settingsRosterDay = day;
  renderSettings();
};

function buildSlotOptions(currentLabel) {
  const opts = ROSTER_SLOTS.map(l =>
    `<option value="${escapeAttr(l)}" ${l === currentLabel ? "selected" : ""}>${escapeHTML(l)}</option>`
  ).join("");
  if (currentLabel && !ROSTER_SLOTS.includes(currentLabel)) {
    return `<option value="${escapeAttr(currentLabel)}" selected>${escapeHTML(currentLabel)} (legacy)</option>` + opts;
  }
  return opts;
}

function buildPersonOptions(currentPerson, includeEmpty) {
  const people = stock.people || DEFAULT_PEOPLE;
  let opts = includeEmpty ? `<option value="">— unassigned —</option>` : "";
  opts += people.map(p =>
    `<option value="${escapeAttr(p)}" ${p === currentPerson ? "selected" : ""}>${escapeHTML(p)}</option>`
  ).join("");
  const isOther = currentPerson && !people.includes(currentPerson);
  opts += `<option value="__other__" ${isOther ? "selected" : ""}>Other…</option>`;
  if (isOther) {
    opts = `<option value="${escapeAttr(currentPerson)}" selected>${escapeHTML(currentPerson)} (custom)</option>` + opts;
  }
  return opts;
}

function renderSettings() {
  if (currentRole !== "admin") return;
  ensureRosterShape();

  const m = document.getElementById("setShowMenu");
  const r = document.getElementById("setShowRoster");
  const s = document.getElementById("setAllowStaffSwap");
  if (m) m.checked = !!stock.homeSettings.showMenu;
  if (r) r.checked = !!stock.homeSettings.showRoster;
  if (s) s.checked = !!stock.homeSettings.allowStaffSwap;

  const daysWrap = document.getElementById("settingsRosterDays");
  if (daysWrap) {
    daysWrap.innerHTML = weekdays.map(d =>
      `<button class="${d === settingsRosterDay ? "active" : ""}" onclick="window.changeSettingsRosterDay('${escapeAttr(d)}')">${d.slice(0,3)}</button>`
    ).join("");
  }

  const list = document.getElementById("settingsRosterList");
  if (list) {
    const slots = templateSlots(settingsRosterDay);
    if (slots.length === 0) {
      list.innerHTML = `<div class="empty">No template slots for ${settingsRosterDay} yet.</div>`;
    } else {
      list.innerHTML = slots.map(sl => `
        <div class="settings-roster-row" data-slotid="${escapeAttr(sl.id)}">
          <select class="slot-select" onchange="window.updateRosterSlot('${escapeAttr(sl.id)}','label',this.value)">
            ${buildSlotOptions(sl.label)}
          </select>
          <select class="person-select" onchange="window.onRosterPersonChange('${escapeAttr(sl.id)}',this.value)">
            ${buildPersonOptions(sl.person, false)}
          </select>
          <input class="person-other hidden" type="text" placeholder="New person name" maxlength="60"
                 onchange="window.updateRosterSlot('${escapeAttr(sl.id)}','person',this.value)">
          <button class="btn-del" title="Delete slot" onclick="window.deleteRosterSlot('${escapeAttr(sl.id)}')">✕</button>
        </div>`).join("");
    }
  }

  populateNewSlotDropdowns();
  renderRosterHistory();
}

function populateNewSlotDropdowns() {
  const slotSel = document.getElementById("newSlotLabel");
  if (slotSel) {
    slotSel.innerHTML = ROSTER_SLOTS.map(l =>
      `<option value="${escapeAttr(l)}">${escapeHTML(l)}</option>`
    ).join("");
  }
  const personSel = document.getElementById("newSlotPersonSelect");
  if (personSel) {
    const current = personSel.value;
    personSel.innerHTML = buildPersonOptions(current, true);
  }
  const otherInput = document.getElementById("newSlotPersonOther");
  if (otherInput) otherInput.classList.add("hidden");
}

window.onNewSlotPersonChange = function () {
  const sel = document.getElementById("newSlotPersonSelect");
  const other = document.getElementById("newSlotPersonOther");
  if (!sel || !other) return;
  if (sel.value === "__other__") {
    other.classList.remove("hidden");
    other.focus();
  } else {
    other.classList.add("hidden");
    other.value = "";
  }
};

window.onRosterPersonChange = function (slotId, value) {
  const row = document.querySelector(`.settings-roster-row[data-slotid="${CSS.escape(slotId)}"]`);
  if (!row) return;
  const other = row.querySelector(".person-other");
  if (!other) return;
  if (value === "__other__") {
    other.classList.remove("hidden");
    other.focus();
  } else if (value === "") {
    other.classList.add("hidden");
    other.value = "";
    window.updateRosterSlot(slotId, "person", "");
  } else {
    other.classList.add("hidden");
    other.value = "";
    window.updateRosterSlot(slotId, "person", value);
  }
};

window.updateRosterSlot = function (id, field, value) {
  if (!requireAdmin("Roster edit")) return;
  const slots = templateSlots(settingsRosterDay);
  const sl = slots.find(s => s.id === id);
  if (!sl) return;
  if (field === "label") {
    sl.label = String(value || "").trim().slice(0, 40) || "Slot";
  } else if (field === "person") {
    const v = String(value || "").trim().slice(0, 60);
    if (v === "__other__") return;
    sl.person = v;
    if (v && !(stock.people || []).some(p => nameKey(p) === nameKey(v))) {
      stock.people = [...(stock.people || []), v];
    }
    window.toast(v ? `${sl.label} → ${v} (template)` : `${sl.label} unassigned (template)`);
  }
  logRosterHistory({
    type: "edit", weekday: settingsRosterDay,
    label: sl.label, person: sl.person, note: `field:${field}`
  });
  save();
  window.renderHome();
  renderSettings();
};

window.addRosterSlot = function () {
  if (!requireAdmin("Roster edit")) return;
  ensureRosterShape();
  const labelEl = document.getElementById("newSlotLabel");
  const personSel = document.getElementById("newSlotPersonSelect");
  const otherInput = document.getElementById("newSlotPersonOther");
  const label = labelEl.value;
  let person = personSel ? personSel.value : "";
  if (person === "__other__") {
    person = otherInput ? otherInput.value.trim().slice(0, 60) : "";
    if (!person) { window.toast("Enter the new person's name"); if (otherInput) otherInput.focus(); return; }
  }
  if (!label) { window.toast("Select a slot"); return; }
  const slots = templateSlots(settingsRosterDay);
  if (slots.some(s => nameKey(s.label) === nameKey(label))) {
    window.toast(`"${label}" already exists for ${settingsRosterDay}`);
    return;
  }
  slots.push({ id: uid(), label: label.slice(0, 40), person });
  if (person && !(stock.people || []).some(p => nameKey(p) === nameKey(person))) {
    stock.people = [...(stock.people || []), person];
  }
  if (otherInput) { otherInput.value = ""; otherInput.classList.add("hidden"); }
  logRosterHistory({
    type: "add", weekday: settingsRosterDay,
    label: label.slice(0, 40), person
  });
  save();
  window.renderHome();
  renderSettings();
  window.toast(`Slot "${label}" added${person ? ` → ${person}` : ""}`);
};

window.deleteRosterSlot = function (id) {
  if (!requireAdmin("Roster edit")) return;
  ensureRosterShape();
  const slots = templateSlots(settingsRosterDay);
  const sl = slots.find(s => s.id === id);
  if (!sl) return;
  if (!confirm(`Delete slot "${sl.label}"${sl.person ? ` (${sl.person})` : ""} from ${settingsRosterDay}?`)) return;
  stock.roster[settingsRosterDay].slots = slots.filter(s => s.id !== id);
  logRosterHistory({
    type: "delete", weekday: settingsRosterDay,
    label: sl.label, person: sl.person
  });
  save();
  window.renderHome();
  renderSettings();
  window.toast(`Slot "${sl.label}" deleted`);
};

/* ---- Roster history with delete ---- */
window.onRosterHistoryFilterChange = function (value) {
  rosterHistoryFilter = ["all","swap","template"].includes(value) ? value : "all";
  renderRosterHistory();
};

function currentRosterHistoryFiltered() {
  let entries = stock.rosterHistory;
  if (rosterHistoryFilter === "swap") entries = entries.filter(e => e.type === "swap");
  else if (rosterHistoryFilter === "template") entries = entries.filter(e => e.type !== "swap");
  return entries;
}

function renderRosterHistory() {
  if (currentRole !== "admin") return;
  ensureRosterShape();
  const list = document.getElementById("rosterHistoryList");
  const badge = document.getElementById("rosterHistoryBadge");
  if (!list) return;

  const entries = currentRosterHistoryFiltered();

  if (badge) badge.textContent = String(entries.length);
  if (entries.length === 0) {
    list.innerHTML = `<div class="empty">No roster history yet.</div>`;
    return;
  }

  list.innerHTML = entries.map(e => {
    const when = new Date(e.at).toLocaleString();
    const isSwap = e.type === "swap";
    const typeLabel = e.type;
    const typeClass = isSwap ? "rhe-type-swap" : "rhe-type-template";
    let title, sub;
    if (isSwap) {
      title = `${e.fromLabel}: ${e.fromPerson || "—"} ↔ ${e.toLabel}: ${e.toPerson || "—"}`;
      sub = `${e.weekday} (${e.dateKey})`;
    } else {
      title = `${e.label}: ${e.person || "—"} (${e.type})`;
      sub = e.weekday || (e.dateKey ? `${e.dateKey} (today)` : "");
    }
    const canDelete = currentRole === "admin";
    return `<div class="roster-history-entry" data-rhid="${escapeAttr(e.id)}">
      <div class="rhe-head">
        <span class="rhe-title"><span class="rhe-type ${typeClass}">${typeLabel}</span>${escapeHTML(title)}</span>
        <span class="rhe-when">${escapeHTML(when)} · ${escapeHTML(sub)} · by ${e.by}</span>
      </div>
      ${canDelete ? `<button class="rhe-delete" title="Delete this entry" aria-label="Delete this entry" data-delrh="${escapeAttr(e.id)}">✕</button>` : ""}
    </div>`;
  }).join("");

  list.querySelectorAll("[data-delrh]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteRosterHistoryEntry(btn.dataset.delrh);
    });
  });
}

window.deleteRosterHistoryEntry = function (id) {
  if (!requireAdmin("Delete roster history entry")) return;
  const entry = stock.rosterHistory.find(h => h.id === id);
  if (!entry) return;
  const when = new Date(entry.at).toLocaleString();
  const desc = entry.type === "swap"
    ? `${entry.fromLabel}: ${entry.fromPerson || "—"} ↔ ${entry.toLabel}: ${entry.toPerson || "—"}`
    : `${entry.label}: ${entry.person || "—"} (${entry.type})`;
  if (!confirm(`Delete this roster history entry?\n\n${desc}\n${when}\n\nThis cannot be undone.`)) return;
  stock.rosterHistory = stock.rosterHistory.filter(h => h.id !== id);
  save();
  renderRosterHistory();
  window.toast("Roster history entry deleted");
};

window.deleteAllRosterHistory = function () {
  if (!requireAdmin("Clear roster history")) return;
  const entries = currentRosterHistoryFiltered();
  if (entries.length === 0) { window.toast("Nothing to delete with the current filter"); return; }
  const isAll = entries.length === stock.rosterHistory.length;
  const msg = isAll
    ? `Delete ALL ${entries.length} roster history entr${entries.length === 1 ? "y" : "ies"}?\n\nThis cannot be undone.`
    : `Delete ${entries.length} matching roster history entr${entries.length === 1 ? "y" : "ies"} (filter: ${rosterHistoryFilter})?\n\nThis cannot be undone.`;
  if (!confirm(msg)) return;
  const toRemove = new Set(entries.map(e => e.id));
  stock.rosterHistory = stock.rosterHistory.filter(e => !toRemove.has(e.id));
  save();
  renderRosterHistory();
  window.toast(`Deleted ${toRemove.size} roster history entr${toRemove.size === 1 ? "y" : "ies"}`);
};

/* ============================================================
   REPORTS
   ============================================================ */
function reportMonthOptions() {
  const months = new Set();
  stock.collectionLog.forEach(e => {
    const d = new Date(e.at);
    if (isNaN(d)) return;
    months.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  });
  return [...months].sort().reverse();
}
function monthLabelFromKey(k) {
  const [y, m] = k.split("-");
  const d = new Date(Number(y), Number(m) - 1, 1);
  return d.toLocaleString(undefined, { month: "long", year: "numeric" });
}
function startOfWeek(d) {
  const x = new Date(d);
  const day = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - day);
  x.setHours(0,0,0,0);
  return x;
}
function reportPeriodRange() {
  const now = new Date();
  if (reportsPeriod === "this-week") {
    const s = startOfWeek(now);
    const e = new Date(s); e.setDate(e.getDate() + 7);
    return { from: s, to: e };
  }
  if (reportsPeriod === "last-week") {
    const e = startOfWeek(now);
    const s = new Date(e); s.setDate(s.getDate() - 7);
    return { from: s, to: e };
  }
  if (reportsPeriod === "this-month") {
    const s = new Date(now.getFullYear(), now.getMonth(), 1);
    const e = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return { from: s, to: e };
  }
  if (reportsPeriod === "last-month") {
    const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const e = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: s, to: e };
  }
  if (reportsPeriod === "custom-month" && reportsMonthFilter) {
    const [y, m] = reportsMonthFilter.split("-");
    const s = new Date(Number(y), Number(m) - 1, 1);
    const e = new Date(Number(y), Number(m), 1);
    return { from: s, to: e };
  }
  return { from: new Date(0), to: new Date(8640000000000000) };
}

window.onReportsPeriodChange = function (value) {
  reportsPeriod = value;
  const wrap = document.getElementById("reportsMonthWrap");
  if (wrap) wrap.style.display = value === "custom-month" ? "" : "none";
  renderReports();
};
window.onReportsMonthChange = function (value) { reportsMonthFilter = value; renderReports(); };
window.onReportsSearch = function (value) { reportsSearchFilter = String(value || "").trim(); renderReports(); };
window.clearReportsSearch = function () {
  reportsSearchFilter = "";
  const el = document.getElementById("reportsSearch");
  if (el) el.value = "";
  renderReports();
};

function renderReports() {
  if (currentRole !== "admin") return;
  const list = document.getElementById("reportsList");
  const badge = document.getElementById("reportsBadge");
  const monthWrap = document.getElementById("reportsMonthWrap");
  const monthSel = document.getElementById("reportsMonth");
  if (!list) return;

  if (monthWrap) monthWrap.style.display = reportsPeriod === "custom-month" ? "" : "none";
  if (monthSel) {
    const opts = reportMonthOptions();
    const cur = reportsMonthFilter;
    monthSel.innerHTML = `<option value="">Pick a month…</option>` +
      opts.map(k => `<option value="${k}" ${cur === k ? "selected" : ""}>${escapeHTML(monthLabelFromKey(k))}</option>`).join("");
    if (cur && !opts.includes(cur)) { reportsMonthFilter = ""; monthSel.value = ""; }
  }

  const { from, to } = reportPeriodRange();
  const filter = reportsSearchFilter.toLowerCase();
  const inRange = stock.collectionLog.filter(e => {
    const d = new Date(e.at);
    return d >= from && d < to;
  });
  const filtered = filter ? inRange.filter(e => e.itemName.toLowerCase().includes(filter)) : inRange;

  if (badge) badge.textContent = String(filtered.length);

  if (filtered.length === 0) {
    list.innerHTML = `<div class="report-empty">No collections in this period.</div>`;
    return;
  }

  const groups = new Map();
  filtered.forEach(e => {
    const k = nameKey(e.itemName);
    if (!groups.has(k)) groups.set(k, { name: e.itemName, entries: [] });
    groups.get(k).entries.push(e);
  });

  const groupList = [...groups.values()].sort((a, b) => byName(a.name, b.name));

  list.innerHTML = groupList.map(g => {
    const isOpen = reportsExpanded.has(nameKey(g.name));
    const totalsByUnit = {};
    g.entries.forEach(e => {
      const u = e.baseUnit || e.unit || "piece";
      totalsByUnit[u] = (totalsByUnit[u] || 0) + (e.baseQty || e.qty || 0);
    });
    const totalStr = Object.entries(totalsByUnit).map(([u, n]) => `${n} ${u}`).join(" + ");

    const entriesHTML = g.entries
      .sort((a, b) => new Date(b.at) - new Date(a.at))
      .map(e => {
        const when = new Date(e.at).toLocaleString();
        return `<div class="report-entry">
          <span class="e-when">${escapeHTML(when)} · ${escapeHTML(e.day || "")}</span>
          <span class="e-qty">${e.qty}</span>
          <span class="e-unit">${escapeHTML(e.unit || "")}</span>
          <button class="e-del" title="Delete entry" data-delrep="${escapeAttr(e.id)}">✕</button>
        </div>`;
      }).join("");

    return `<div class="report-group ${isOpen ? "open" : ""}" data-repgroup="${escapeAttr(g.name)}">
      <div class="report-row" data-reptoggle="${escapeAttr(g.name)}">
        <span class="r-chev">▸</span>
        <span class="r-name">${escapeHTML(g.name)}</span>
        <span class="r-qty">${escapeHTML(totalStr)}</span>
        <span class="r-unit">${g.entries.length} collect${g.entries.length === 1 ? "" : "s"}</span>
      </div>
      <div class="report-entries">${entriesHTML}</div>
    </div>`;
  }).join("");

  list.querySelectorAll("[data-reptoggle]").forEach(row => {
    row.addEventListener("click", () => {
      const key = nameKey(row.dataset.reptoggle);
      if (reportsExpanded.has(key)) reportsExpanded.delete(key);
      else reportsExpanded.add(key);
      renderReports();
    });
  });
  list.querySelectorAll("[data-delrep]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteReportEntry(btn.dataset.delrep);
    });
  });
}

window.deleteReportEntry = function (id) {
  if (!requireAdmin("Delete report entry")) return;
  const entry = stock.collectionLog.find(e => e.id === id);
  if (!entry) return;
  if (!confirm(`Delete this collection entry?\n\n${entry.itemName} · ${entry.qty} ${entry.unit}\n${new Date(entry.at).toLocaleString()}\n\nGodown stock will NOT be restored.`)) return;
  stock.collectionLog = stock.collectionLog.filter(e => e.id !== id);
  save();
  renderReports();
  window.toast("Collection entry deleted");
};

/* ============================================================
   TOP-LEVEL RENDER
   ============================================================ */
window.render = function () {
  renderDays();
  renderCatalog();
  renderUpdate();
  renderGodown();
  renderAlerts();
  renderShipment();
  renderHistory();
  renderCutlery();
  renderMenu();
  renderHome();
  renderSettings();
  renderReports();
  if (currentRole === "admin") {
    document.querySelectorAll(".admin-only").forEach(el => el.classList.remove("hidden"));
  }
};

/* ============================================================
   BOOTSTRAP
   ============================================================ */
function wireStaticHandlers() {
  document.querySelectorAll(".color-swatch").forEach(sw => {
    sw.addEventListener("click", () => window.setAppColor(sw.dataset.color));
  });
  applyTheme(currentTheme);
  window.setAppColor(currentColor);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      ["historyModal","cutleryModal","releaseModal","menuDishModal"].forEach(id => {
        const el = document.getElementById(id);
        if (el && !el.classList.contains("hidden")) el.classList.add("hidden");
      });
    }
  });
}

(async function boot() {
  try {
    wireStaticHandlers();
    await loadStockFromFirebase();
    ensureRosterShape();
    ensureMenuShape();
    window.render();
    syncCatalogFromGodown();
    renderCatalog();
  } catch (e) {
    console.error("Boot failed:", e);
    window.toast("Failed to initialise app");
  }
})();
