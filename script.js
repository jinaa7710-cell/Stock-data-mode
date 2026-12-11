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
};

function applyRoleToUI() {
  const isStaff = currentRole === "staff";
  document.querySelectorAll(".admin-only").forEach(el => el.classList.toggle("hidden", isStaff));
  const visible = [...document.querySelectorAll('[role="tabpanel"]')]
    .filter(sec => !sec.classList.contains("hidden")).map(s => s.id);
  const restrictedForStaff = ["shipment", "alert", "reports"];
  if (isStaff && visible.some(v => restrictedForStaff.includes(v))) {
    window.showPage("data", document.querySelector('.tabs button[data-tab="data"]'));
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
  collectionLog: []
};
let shipment = [];
let shipmentMeta = { supplier: "", date: "", notes: "" };
let shipmentHistory = [];
let activeHistoryId = null;
let godownFilter = "", catalogFilter = "", alertFilter = "";
let cutlerySearch = "", cutleryMonthFilter = "";
let cutleryEditingId = null;
let releaseEditingId = null;

/* ============================================================
   REPORTS: expanded-row state (module-scope, not persisted)
   ============================================================ */
let reportsExpanded = new Set();      // set of "itemName||unit" keys currently expanded
let reportsPeriod = "this-month";
let reportsMonthFilter = "";
let reportsSearchFilter = "";

function makeEmptyDay() { return { catalog: [], items: [], hidden: [] }; }
function nameKey(name) { return String(name || "").trim().toLowerCase(); }
function byName(a, b) {
  const an = typeof a === "string" ? a : (a?.name ?? "");
  const bn = typeof b === "string" ? b : (b?.name ?? "");
  return String(an).localeCompare(String(bn), undefined, { sensitivity: "base" });
}

/* ============================================================
   SANITIZE
   ============================================================ */
function sanitizeStock(parsed) {
  const fresh = {
    days: {}, godown: [], shipment: [], shipmentMeta: {},
    shipmentHistory: [], pendingRequests: [], cutlery: [], cutleryHistory: [],
    collectionLog: []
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

  /* ===== APPEND-ONLY COLLECTION LOG ===== */
  fresh.collectionLog = Array.isArray(parsed?.collectionLog)
    ? parsed.collectionLog
        .filter(e => e && typeof e.itemName === "string")
        .map(e => ({
          id: typeof e.id === "string" && e.id ? e.id : uid(),        // backfill legacy entries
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

  return fresh;
}

/* ============================================================
   COLLECTION LOG HELPERS (append-only)
   ============================================================ */
function logCollection(item, dayName) {
  const g = findGodown(item.name);
  const unit = item.unit || g?.unit || "piece";
  const baseQty = g ? toBaseQty(item.qty, unit, g) : item.qty;
  const entry = {
    id: uid(),
    itemName: item.name,
    day: dayName || selectedDay,
    qty: item.qty,
    unit,
    baseQty,
    baseUnit: g?.unit || unit,
