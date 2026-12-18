"use client";

import Image from "next/image";
import {
  Activity,
  BadgeCheck,
  Bell,
  Bot,
  Box,
  Boxes,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  Droplet,
  Filter,
  Gauge,
  Headphones,
  Heart,
  History,
  Home,
  LayoutDashboard,
  MapPin,
  Menu,
  MessageCircleMore,
  Minus,
  Moon,
  MoreHorizontal,
  PackageCheck,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Star,
  Store,
  Sun,
  Truck,
  UserRound,
  Users,
  Wrench,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AccountGate, ProfileDialog, messageFor } from "./account";
import { CheckoutModal, razorpayReady } from "./checkout";
import type { Member } from "@/lib/firebase/auth";
import { bookService, moveRecord, orderOnDelivery, reviewDealer, statusFlow, watchWorkspace, type Coordinates, type Dealer, type Order, type ServiceTicket } from "@/lib/firebase/records";
import { startRazorpayCheckout } from "@/lib/firebase/payments";
import { categories, money, products, type Category, type Product } from "@/lib/catalog";
import { enableNativePushNotifications, listenForPushNotifications } from "@/lib/firebase/push";

type Role = "customer" | "dealer" | "admin";
type Screen = "home" | "shop" | "orders" | "service" | "dealers" | "automation";
type CartLine = { product: Product; quantity: number };
type AppNotification = {
  id: string;
  title: string;
  detail: string;
  icon: LucideIcon;
  tone: "blue" | "teal" | "amber";
  target: Screen;
  read: boolean;
};

const initialOrders: Order[] = [
  {
    id: "AQ-24081",
    customer: "Meera Krishnan",
    kind: "Retail",
    items: 2,
    total: 18498,
    status: "Out for delivery",
    placedAt: "Today, 9:42 AM",
    address: "Adyar, Chennai",
    payment: "Razorpay •••• 4242",
  },
  {
    id: "AQ-24080",
    customer: "Sri Balaji Traders",
    kind: "Dealer",
    items: 24,
    total: 86240,
    status: "Packed",
    placedAt: "Today, 8:18 AM",
    address: "Tambaram, Chennai",
    payment: "Razorpay UPI",
  },
  {
    id: "AQ-24079",
    customer: "Arun Prakash",
    kind: "Retail",
    items: 1,
    total: 11999,
    status: "Delivered",
    placedAt: "Yesterday, 5:06 PM",
    address: "Velachery, Chennai",
    payment: "Razorpay •••• 8891",
  },
];

const initialDealers: Dealer[] = [
  { id: "DL-108", name: "Aqua Home Systems", city: "Coimbatore", phone: "+91 98402 77108", status: "Pending", volume: "₹1.2L/mo" },
  { id: "DL-107", name: "Sri Balaji Traders", city: "Chennai", phone: "+91 99414 23820", status: "Approved", volume: "₹86K/mo" },
  { id: "DL-106", name: "Clear Drop Agency", city: "Madurai", phone: "+91 98841 48016", status: "Pending", volume: "₹74K/mo" },
  { id: "DL-105", name: "Pure Life Solutions", city: "Puducherry", phone: "+91 97910 56105", status: "Approved", volume: "₹1.5L/mo" },
];

const initialTickets: ServiceTicket[] = [
  { id: "SV-1082", customer: "Naveen Kumar", device: "Aura RO+UV Copper", issue: "Annual maintenance", slot: "Today, 2–4 PM", status: "In progress" },
  { id: "SV-1081", customer: "Divya S", device: "Nova Alkaline RO", issue: "Low water flow", slot: "Today, 4–6 PM", status: "Scheduled" },
  { id: "SV-1080", customer: "Karthik R", device: "Glacier Tabletop", issue: "Installation", slot: "Tomorrow, 10–12 PM", status: "Scheduled" },
];

const initialNotifications: AppNotification[] = [
  {
    id: "delivery",
    title: "Order AQ-24081 is on the way",
    detail: "Expected today before 7 PM",
    icon: PackageCheck,
    tone: "blue",
    target: "orders",
    read: false,
  },
  {
    id: "service",
    title: "Service visit confirmed",
    detail: "Technician assigned for tomorrow",
    icon: Wrench,
    tone: "teal",
    target: "service",
    read: false,
  },
  {
    id: "automation",
    title: "Daily post published",
    detail: "Instagram automation · 8:00 AM",
    icon: Sparkles,
    tone: "amber",
    target: "automation",
    read: true,
  },
];


const roleMeta: Record<Role, { label: string; person: string; subtitle: string }> = {
  customer: { label: "Customer", person: "Prashant", subtitle: "Personal account" },
  dealer: { label: "Dealer", person: "Sri Balaji Traders", subtitle: "Approved partner" },
  admin: { label: "Admin", person: "Operations team", subtitle: "Full access" },
};

const customerNav: { screen: Screen; label: string; icon: LucideIcon }[] = [
  { screen: "home", label: "Home", icon: Home },
  { screen: "shop", label: "Shop", icon: Store },
  { screen: "orders", label: "My orders", icon: History },
  { screen: "service", label: "Book service", icon: Wrench },
];

const dealerNav: { screen: Screen; label: string; icon: LucideIcon }[] = [
  { screen: "home", label: "Overview", icon: LayoutDashboard },
  { screen: "shop", label: "Wholesale catalog", icon: Boxes },
  { screen: "orders", label: "Bulk orders", icon: History },
  { screen: "service", label: "Partner support", icon: Headphones },
];

const adminNav: { screen: Screen; label: string; icon: LucideIcon }[] = [
  { screen: "home", label: "Dashboard", icon: LayoutDashboard },
  { screen: "orders", label: "Orders", icon: ShoppingBag },
  { screen: "dealers", label: "Dealers", icon: Users },
  { screen: "service", label: "Service desk", icon: Wrench },
  { screen: "automation", label: "AI automation", icon: Bot },
];

function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

function ProductCard({ product, role, onAdd, onOpen }: { product: Product; role: Role; onAdd: () => void; onOpen: () => void }) {
  const price = role === "dealer" ? product.dealerPrice : product.price;
  return (
    <article className="product-card">
      <button className="product-image" onClick={onOpen} aria-label={`View ${product.name}`}>
        <Image src={product.image} alt={product.name} fill sizes="(max-width: 700px) 50vw, 240px" loading={product.id === "pur-1" ? "eager" : "lazy"} />
        {product.badge && <span className="product-badge">{product.badge}</span>}
        <span className="zoom-hint"><Search size={14} /> Quick view</span>
      </button>
      <div className="product-copy">
        <div className="eyebrow-row">
          <span>{product.category}</span>
          <span className="rating"><Star size={13} fill="currentColor" /> {product.rating}</span>
        </div>
        <button className="product-title" onClick={onOpen}>{product.name}</button>
        <div className="stock-line"><span className="stock-dot" /> In stock · {product.stock} units</div>
        <div className="product-footer">
          <div>
            <strong>{money(price)}</strong>
            {role === "dealer" && <span className="retail-price">{money(product.price)}</span>}
          </div>
          <button className="add-button" onClick={onAdd} aria-label={`Add ${product.name} to cart`}>
            <Plus size={18} />
          </button>
        </div>
      </div>
    </article>
  );
}

function StatusPill({ status }: { status: string }) {
  return <span className={cx("status-pill", `status-${status.toLowerCase().replaceAll(" ", "-")}`)}>{status}</span>;
}

export function WaterApp({adminOnly = false}: {adminOnly?: boolean}) {
  return <AccountGate adminOnly={adminOnly}>{(member, leave) =>
    <Workspace key={member ? member.uid + member.role : "demo"} member={member} leave={leave}/>
  }</AccountGate>;
}

function Workspace({member, leave}: {member: Member | null; leave: () => void}) {
  const [role, setRole] = useState<Role>(member?.role ?? "customer");
  const [profileOpen, setProfileOpen] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [orderId, setOrderId] = useState("");
  const [syncError, setSyncError] = useState("");
  const [ready, setReady] = useState(!member);
  const person = member?.name || roleMeta[role].person;
  const [screen, setScreen] = useState<Screen>("home");
  const [dark, setDark] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>(member ? [] : initialNotifications);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [orders, setOrders] = useState<Order[]>(member ? [] : initialOrders);
  const [dealers, setDealers] = useState<Dealer[]>(member ? [] : initialDealers);
  const [tickets, setTickets] = useState<ServiceTicket[]>(member ? [] : initialTickets);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState(1);
  const [serviceOpen, setServiceOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [pushState, setPushState] = useState<"idle" | "loading" | "enabled">("idle");

  useEffect(() => {
    if (member) {
      setDark(localStorage.getItem("aquaflow-theme") === "dark");
      setHydrated(true);
      return;
    }
    const saved = window.localStorage.getItem("aquaflow-demo-state");
    if (saved) {
      try {
        const data = JSON.parse(saved);
        if (data.orders) setOrders(data.orders);
        if (data.dealers) setDealers(data.dealers);
        if (data.tickets) setTickets(data.tickets);
        if (data.notificationReadIds) {
          const readIds = new Set<string>(data.notificationReadIds);
          setNotifications((current) => current.map((item) => ({ ...item, read: readIds.has(item.id) })));
        }
        if (typeof data.dark === "boolean") setDark(data.dark);
      } catch {
        // Keep seeded demo data if local storage is invalid.
      }
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated && member) {
      localStorage.setItem("aquaflow-theme", dark ? "dark" : "light");
    } else if (hydrated) {
      window.localStorage.setItem("aquaflow-demo-state", JSON.stringify({
        orders,
        dealers,
        tickets,
        dark,
        notificationReadIds: notifications.filter((item) => item.read).map((item) => item.id),
      }));
    }
  }, [orders, dealers, tickets, dark, notifications, hydrated]);

  useEffect(() => {
    const handleKeyboard = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
      if (event.key === "Escape") {
        setSearchOpen(false);
        setNotificationsOpen(false);
        setRoleMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyboard);
    return () => window.removeEventListener("keydown", handleKeyboard);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let stopListening = () => undefined;
    void listenForPushNotifications((title, body) => {
      setNotifications((current) => [{
        id: `push-${Date.now()}`,
        title,
        detail: body,
        icon: Bell,
        tone: "blue",
        target: "orders",
        read: false,
      }, ...current]);
    }).then((cleanup) => { stopListening = cleanup; });
    return () => stopListening();
  }, []);

  useEffect(() => {
    if (!member) return;
    const known = new Map<string, string>();
    const loaded = new Set<string>();
    function notices(rows: {id:string; status:string}[], target: Screen) {
      for (const row of rows) {
        const previous = known.get(row.id);
        known.set(row.id, row.status);
        if (loaded.has(target) && previous !== row.status) {
          const title = target === "orders" ? "Order " + row.id : target === "service" ? "Visit " + row.id : "Dealer application";
          setNotifications(old => [{ id: row.id + row.status, title, detail: row.status, icon: target === "service" ? Wrench : Bell, tone: "blue", target, read: false } as AppNotification, ...old].slice(0,25));
        }
      }
      loaded.add(target);
    }
    return watchWorkspace(member, rows => {setReady(true);setOrders(rows);notices(rows,"orders");},
      rows => {setTickets(rows);notices(rows,"service");},
      rows => {setDealers(rows);notices(rows,"dealers");}, error => setSyncError(messageFor(error)));
  }, [member?.uid, member?.role]);

  const nav = role === "admin" ? adminNav : role === "dealer" ? dealerNav : customerNav;
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const cartTotal = cart.reduce((sum, line) => sum + (role === "dealer" ? line.product.dealerPrice : line.product.price) * line.quantity, 0);
  const unreadCount = notifications.filter((item) => !item.read).length;

  const switchRole = (nextRole: Role) => {
    if (member) return;
    setRole(nextRole);
    setScreen("home");
    setCart([]);
    setMenuOpen(false);
    setRoleMenuOpen(false);
    setNotificationsOpen(false);
    setToast(`${roleMeta[nextRole].label} workspace ready`);
  };

  const changeScreen = (next: Screen) => {
    setScreen(next);
    setMenuOpen(false);
    setRoleMenuOpen(false);
    setSearchOpen(false);
  };

  const openNotification = (notification: AppNotification) => {
    setNotifications((current) => current.map((item) => item.id === notification.id ? { ...item, read: true } : item));
    setNotificationsOpen(false);
    changeScreen(notification.target === "automation" && role !== "admin" ? "home" : notification.target);
  };

  const markAllNotificationsRead = () => {
    setNotifications((current) => current.map((item) => ({ ...item, read: true })));
  };

  const enableDeviceAlerts = async () => {
    setPushState("loading");
    try {
      await enableNativePushNotifications();
      setPushState("enabled");
      setToast("Device alerts enabled");
    } catch (error) {
      setPushState("idle");
      setToast(error instanceof Error ? error.message : "Could not enable device alerts");
    }
  };

  const addToCart = (product: Product, amount = role === "dealer" ? 5 : 1) => {
    if ((cart.find(l => l.product.id === product.id)?.quantity || 0) + amount > 100) return setToast("Maximum 100 units per item");
    if (cart.length >= 12 && !cart.some(l => l.product.id === product.id)) return setToast("Maximum 12 different items per order");
    setCart((current) => {
      const existing = current.find((line) => line.product.id === product.id);
      if (existing) return current.map((line) => line.product.id === product.id ? { ...line, quantity: line.quantity + amount } : line);
      return [...current, { product, quantity: amount }];
    });
    setToast(role === "dealer" ? `${amount} units added to bulk order` : "Added to your cart");
  };

  const updateQuantity = (id: string, amount: number) => {
    const minimum = role === "dealer" ? 5 : 1;
    setCart((current) => current
      .map((line) => line.product.id === id ? { ...line, quantity: Math.min(100, line.quantity + amount) } : line)
      .filter((line) => line.quantity >= minimum));
  };

  const placeOrder = async (address: string, pin: Coordinates | null, online: boolean) => {
    if (!cart.length || role === "admin") throw new Error("Check your cart before ordering.");
    const items = cart.map(line => ({productId: line.product.id, quantity: line.quantity}));
    let id: string;
    if (member) {
      id = online ? await startRazorpayCheckout(items, role, address, pin, cartTotal)
        : await orderOnDelivery(member, items, address, pin);
    } else {
      id = "DEMO-" + Date.now().toString().slice(-7);
      setOrders(current => [{ id, customer: person, kind: role === "dealer" ? "Dealer" : "Retail",
        items: cartCount, lines: items, total: cartTotal, status: "New", placedAt: new Date().toLocaleString("en-IN"),
        address, pin, payment: "Demo · No charge" }, ...current]);
    }
    setOrderId(id);
    setCart([]);
    setCheckoutStep(3);
  };

  const advanceOrder = async (id: string) => {
    const current = orders.find(order => order.id === id);
    if (!current) return;
    const status = statusFlow[statusFlow.indexOf(current.status) + 1];
    if (!status) return;
    try {
      if (member) await moveRecord("orders", id, status);
      else setOrders(rows => rows.map(row => row.id === id ? { ...row, status } : row));
      setToast(id + " · " + status);
    } catch(e) { setToast(messageFor(e)); }
  };

  const decide = async (id: string, status: "Approved" | "Rejected") => {
    try {
      if (member) await reviewDealer(id, status);
      else setDealers(rows => rows.map(row => row.id === id ? {...row, status} : row));
      setToast("Application " + status.toLowerCase());
    } catch(e) {setToast(messageFor(e));}
  };
  const moveVisit = async (ticket: ServiceTicket) => {
    const status = ticket.status === "Scheduled" ? "In progress" : "Completed";
    try {
      if (member) await moveRecord("serviceTickets", ticket.id, status);
      else setTickets(rows => rows.map(row => row.id === ticket.id ? {...row, status} : row));
      setToast("Visit " + ticket.id + " · " + status);
    } catch(e) {setToast(messageFor(e));}
  };

  const resetDemo = () => {
    setOrders(initialOrders);
    setDealers(initialDealers);
    setTickets(initialTickets);
    setNotifications(initialNotifications);
    setCart([]);
    window.localStorage.removeItem("aquaflow-demo-state");
    setToast("Demo data restored");
  };

  return (
    <div className={cx("app-shell", dark && "dark")}>
      <aside className={cx("sidebar", menuOpen && "sidebar-open")}>
        <div className="brand">
          <span className="brand-mark"><Droplet size={24} fill="currentColor" /></span>
          <span>Aqua<span>Flow</span></span>
          <button className="mobile-close" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X /></button>
        </div>
        <div className="role-switcher">
          {member ? <button className="role-select-button" onClick={()=>setProfileOpen(true)}><UserRound size={16}/><span>{roleMeta[role].label} profile</span><ChevronRight size={15}/></button> : <>
          <span className="role-label">Viewing as</span>
          <div className={cx("role-select-wrap", roleMenuOpen && "open")}>
            <button
              className="role-select-button"
              onClick={() => setRoleMenuOpen((current) => !current)}
              aria-haspopup="listbox"
              aria-expanded={roleMenuOpen}
            >
              <UserRound size={16} />
              <span>{roleMeta[role].label} demo</span>
              <ChevronDown size={14} />
            </button>
            {roleMenuOpen && (
              <div className="role-menu" role="listbox" aria-label="Select demo role">
                {(["customer", "dealer", "admin"] as Role[]).map((option) => (
                  <button
                    key={option}
                    role="option"
                    aria-selected={role === option}
                    className={cx(role === option && "selected")}
                    onClick={() => switchRole(option)}
                  >
                    <span>{roleMeta[option].label} demo</span>
                    {role === option && <Check size={16} />}
                  </button>
                ))}
              </div>
            )}
          </div>
          </>}
        </div>
        <nav className="side-nav" aria-label="Primary navigation">
          <span className="nav-section">Workspace</span>
          {nav.map((item) => (
            <button key={item.screen} className={cx(screen === item.screen && "active")} onClick={() => changeScreen(item.screen)}>
              <item.icon size={19} />
              <span>{item.label}</span>
              {item.screen === "orders" && role === "admin" && <em>{orders.filter((o) => o.status === "New").length}</em>}
            </button>
          ))}
        </nav>
        <div className="trust-card">
          <span><ShieldCheck size={19} /></span>
          <div><strong>Safe water promise</strong><small>Certified products & service</small></div>
        </div>
        <button className="profile-mini" onClick={() => { setMenuOpen(false); setProfileOpen(true); }}>
          <span className="avatar">{person.slice(0,2).toUpperCase()}</span>
          <span><strong>{person}</strong><small>{member ? roleMeta[role].subtitle : "Offline demo"}</small></span>
          <MoreHorizontal size={18} />
        </button>
      </aside>

      {menuOpen && <button className="sidebar-scrim" onClick={() => setMenuOpen(false)} aria-label="Close navigation" />}

      <main className="main-shell">
        <header className="topbar">
          <button className="menu-button" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu /></button>
          <button className="topbar-search" onClick={() => setSearchOpen(true)} aria-label="Open global search">
            <Search size={18} />
            <span>Search products, orders or services</span>
            <kbd>Ctrl K</kbd>
          </button>
          <div className="topbar-actions">
            <button className="icon-button account-trigger" aria-label="Account" onClick={()=>setProfileOpen(true)}><UserRound size={18}/></button>
            <button className="icon-button mobile-search-trigger" onClick={() => setSearchOpen(true)} aria-label="Search"><Search size={19} /></button>
            <button className="icon-button" onClick={() => setDark(!dark)} aria-label="Toggle dark mode">{dark ? <Sun size={19} /> : <Moon size={19} />}</button>
            <div className="notification-wrap">
              <button
                className="icon-button notification-button"
                onClick={() => setNotificationsOpen(!notificationsOpen)}
                aria-label={`${unreadCount} unread notifications`}
                aria-haspopup="dialog"
                aria-expanded={notificationsOpen}
              >
                <Bell size={19} />
                {unreadCount > 0 && <span className="unread-badge">{unreadCount}</span>}
              </button>
              {notificationsOpen && (
                <div className="notification-panel" role="dialog" aria-label="Notifications">
                  <div className="notification-head">
                    <span><strong>Notifications</strong><small>{unreadCount ? `${unreadCount} unread` : "You’re all caught up"}</small></span>
                    <button onClick={() => setNotificationsOpen(false)} aria-label="Close notifications"><X size={16} /></button>
                  </div>
                  {!notifications.length && <p className="notice-empty">Order and service updates will appear here.</p>}
                  <div className="notice-list">
                  {notifications.map((notification) => (
                    <button
                      className={cx("notification-item", !notification.read && "unread")}
                      key={notification.id}
                      onClick={() => openNotification(notification)}
                    >
                      <span className={cx("notice-icon", notification.tone)}><notification.icon size={17} /></span>
                      <span><strong>{notification.title}</strong><small>{notification.detail}</small></span>
                      {!notification.read && <i aria-label="Unread" />}
                    </button>
                  ))}
                  </div><div className="notification-footer">
                    <button onClick={markAllNotificationsRead} disabled={unreadCount === 0}>Mark all as read</button>
                    {member && <button onClick={enableDeviceAlerts} disabled={pushState !== "idle"}>
                      {pushState === "loading" ? "Enabling…" : pushState === "enabled" ? "Device alerts enabled" : "Enable device alerts"}
                    </button>}
                  </div>
                </div>
              )}
            </div>
            {role !== "admin" && (
              <button className="cart-button" onClick={() => setCartOpen(true)}><ShoppingCart size={19} /><span>Cart</span>{cartCount > 0 && <em>{cartCount}</em>}</button>
            )}
          </div>
        </header>

        <div className="page-content">
          {syncError ? <div role="alert" className="form-error">{syncError}</div> : !ready && <p>Loading your workspace…</p>}
          {role === "admin" ? (
            <AdminView screen={screen} orders={orders} dealers={dealers} tickets={tickets} onAdvanceOrder={advanceOrder} decide={decide} moveVisit={moveVisit} resetDemo={member ? undefined : resetDemo} />
          ) : (
            <CommerceView person={person} shop={()=>changeScreen("shop")} role={role} screen={screen} orders={orders} tickets={tickets} onOpenProduct={setSelectedProduct} onAdd={addToCart} openService={() => setServiceOpen(true)} />
          )}
        </div>

        <nav className="mobile-nav" aria-label="Mobile navigation">
          {nav.slice(0, 4).map((item) => (
            <button key={item.screen} className={cx(screen === item.screen && "active")} onClick={() => changeScreen(item.screen)}><item.icon size={20} /><span>{{home:role === "admin" ? "Dashboard" : "Home", shop:"Shop", orders:"Orders", service:"Service", dealers:"Dealers", automation:"AI"}[item.screen]}</span></button>
          ))}
        </nav>
      </main>

      {searchOpen && (
        <SearchPalette
          role={role}
          query={globalQuery}
          orders={orders}
          dealers={dealers}
          tickets={tickets}
          onQueryChange={setGlobalQuery}
          onClose={() => { setSearchOpen(false); setGlobalQuery(""); }}
          onProduct={(product) => { setSelectedProduct(product); setSearchOpen(false); setGlobalQuery(""); }}
          onNavigate={(target) => { changeScreen(target); setGlobalQuery(""); }}
        />
      )}

      {cartOpen && (
        <div className="overlay" onMouseDown={() => setCartOpen(false)}>
          <aside className="cart-drawer" onMouseDown={(event) => event.stopPropagation()}>
            <div className="drawer-head"><div><span>Your {role === "dealer" ? "bulk order" : "cart"}</span><small>{cartCount} items selected</small></div><button onClick={() => setCartOpen(false)}><X /></button></div>
            <div className="cart-lines">
              {cart.length === 0 ? (
                <div className="empty-state"><span><ShoppingBag /></span><h3>Your cart is ready for something good</h3><p>Explore our certified water care range and add an item to continue.</p><button className="primary-button" onClick={() => { setCartOpen(false); changeScreen("shop"); }}>Browse catalog</button></div>
              ) : cart.map((line) => (
                <article className="cart-line" key={line.product.id}>
                  <div className="cart-thumb"><Image src={line.product.image} alt="" fill sizes="72px" /></div>
                  <div><strong>{line.product.name}</strong><small>{line.product.category}</small><span>{money(role === "dealer" ? line.product.dealerPrice : line.product.price)}</span></div>
                  <div className="quantity"><button onClick={() => updateQuantity(line.product.id, role === "dealer" ? -5 : -1)}><Minus size={14} /></button><span>{line.quantity}</span><button onClick={() => updateQuantity(line.product.id, role === "dealer" ? 5 : 1)}><Plus size={14} /></button></div>
                </article>
              ))}
            </div>
            {cart.length > 0 && (
              <div className="cart-summary">
                <div><span>Subtotal</span><strong>{money(cartTotal)}</strong></div>
                <div><span>Delivery</span><strong className="free">Free</strong></div>
                <div className="cart-total"><span>Total</span><strong>{money(cartTotal)}</strong></div>
                <p><ShieldCheck size={16} /> {member ? razorpayReady ? "Razorpay test or pay on delivery" : "Pay on delivery" : "Offline demo · No charge"}</p>
                <button className="primary-button wide" onClick={() => { setCartOpen(false); setCheckoutOpen(true); setCheckoutStep(1); }}>Continue to checkout</button>
              </div>
            )}
          </aside>
        </div>
      )}

      {selectedProduct && (
        <div className="modal-overlay" onMouseDown={() => { setSelectedProduct(null);setZoom(false); }}>
          <div className="product-modal" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" onClick={() => { setSelectedProduct(null);setZoom(false); }}><X /></button>
            <button aria-label={zoom ? "Reset zoom" : "Zoom product image"} onClick={()=>setZoom(!zoom)} className={cx("product-modal-image", zoom && "zoomed")}><Image src={selectedProduct.image} alt={selectedProduct.name} fill sizes="500px" priority /><span className="zoom-control">{zoom ? "− Reset" : "+ Zoom"}</span></button>
            <div className="product-modal-copy">
              <span className="modal-category">{selectedProduct.category}</span>
              <h2>{selectedProduct.name}</h2>
              <div className="modal-rating"><span><Star size={15} fill="currentColor" /> {selectedProduct.rating}</span> {selectedProduct.reviews} verified reviews</div>
              <p>{selectedProduct.description}</p>
              <ul>{selectedProduct.specs.map((spec) => <li key={spec}><CheckCircle2 size={17} /> {spec}</li>)}</ul>
              <div className="modal-price"><strong>{money(role === "dealer" ? selectedProduct.dealerPrice : selectedProduct.price)}</strong>{role === "dealer" && <span>You save {money(selectedProduct.price - selectedProduct.dealerPrice)} per unit</span>}</div>
              <button className="primary-button wide" onClick={() => { addToCart(selectedProduct); setSelectedProduct(null); setZoom(false); }}>Add {role === "dealer" ? "5 units" : "to cart"}</button>
              <small className="delivery-note"><Truck size={16} /> Free delivery · Installation included where applicable</small>
            </div>
          </div>
        </div>
      )}

      {checkoutOpen && (
        <CheckoutModal step={checkoutStep} member={member} orderId={orderId} total={cartTotal} itemCount={cartCount} setStep={setCheckoutStep} placeOrder={placeOrder} close={() => { setCheckoutOpen(false); if (checkoutStep === 3) changeScreen("orders"); }} />
      )}

      {serviceOpen && (
        <ServiceModal close={() => setServiceOpen(false)} onSubmit={async (ticket) => {
          if (member) await bookService(member, ticket);
          else setTickets(current => [{...ticket,customer:person}, ...current]);
          setServiceOpen(false); setToast("Service visit booked successfully"); changeScreen("service");
        }} />
      )}

      {profileOpen && <ProfileDialog member={member} close={()=>setProfileOpen(false)} leave={leave}/>}
      {toast && <div className="toast"><CheckCircle2 size={19} /> {toast}</div>}
    </div>
  );
}

function SearchPalette({ role, query, orders, dealers, tickets, onQueryChange, onClose, onProduct, onNavigate }: {
  role: Role;
  query: string;
  orders: Order[];
  dealers: Dealer[];
  tickets: ServiceTicket[];
  onQueryChange: (query: string) => void;
  onClose: () => void;
  onProduct: (product: Product) => void;
  onNavigate: (screen: Screen) => void;
}) {
  const normalized = query.trim().toLowerCase();
  const roleNav = role === "admin" ? adminNav : role === "dealer" ? dealerNav : customerNav;
  const productResults = role === "admin" || !normalized ? [] : products.filter((product) =>
    `${product.name} ${product.category} ${product.description}`.toLowerCase().includes(normalized),
  ).slice(0, 6);
  const visibleOrders = orders.filter((order) => role === "admin" || (role === "dealer" ? order.kind === "Dealer" : order.kind === "Retail"));
  const orderResults = !normalized ? [] : visibleOrders.filter((order) =>
    `${order.id} ${order.customer} ${order.status} ${order.address}`.toLowerCase().includes(normalized),
  ).slice(0, 5);
  const serviceResults = !normalized ? [] : tickets.filter((ticket) =>
    `${ticket.id} ${ticket.customer} ${ticket.device} ${ticket.issue} ${ticket.status}`.toLowerCase().includes(normalized),
  ).slice(0, 4);
  const dealerResults = role !== "admin" || !normalized ? [] : dealers.filter((dealer) =>
    `${dealer.id} ${dealer.name} ${dealer.city} ${dealer.status}`.toLowerCase().includes(normalized),
  ).slice(0, 4);
  const hasResults = productResults.length + orderResults.length + serviceResults.length + dealerResults.length > 0;

  return (
    <div className="search-overlay" onMouseDown={onClose}>
      <div className="search-palette" role="dialog" aria-modal="true" aria-label="Global search" onMouseDown={(event) => event.stopPropagation()}>
        <div className="search-input-wrap">
          <Search size={20} />
          <input
            autoFocus
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={role === "admin" ? "Search orders, dealers or service tickets" : "Search products, orders or service"}
            aria-label="Search"
          />
          {query && <button onClick={() => onQueryChange("")} aria-label="Clear search"><X size={16} /></button>}
          <kbd>Esc</kbd>
        </div>
        <div className="search-content">
          {!normalized ? (
            <div className="quick-actions">
              <span className="search-section-label">Quick actions</span>
              {roleNav.map((item) => (
                <button key={item.screen} onClick={() => onNavigate(item.screen)}>
                  <span><item.icon size={18} /></span>
                  <span><strong>{item.label}</strong><small>Open {item.label.toLowerCase()}</small></span>
                </button>
              ))}
            </div>
          ) : (
            <div className="search-results">
              {productResults.length > 0 && (
                <section>
                  <span className="search-section-label">Products</span>
                  {productResults.map((product) => (
                    <button className="search-result" key={product.id} onClick={() => onProduct(product)}>
                      <span className="search-product-image"><Image src={product.image} alt="" fill sizes="48px" /></span>
                      <span><strong>{product.name}</strong><small>{product.category} · {money(role === "dealer" ? product.dealerPrice : product.price)}</small></span>
                      <span className="result-meta">View</span>
                    </button>
                  ))}
                </section>
              )}
              {orderResults.length > 0 && (
                <section>
                  <span className="search-section-label">Orders</span>
                  {orderResults.map((order) => (
                    <button className="search-result" key={order.id} onClick={() => onNavigate("orders")}>
                      <span className="search-result-icon blue"><PackageCheck size={18} /></span>
                      <span><strong>{order.id} · {order.customer}</strong><small>{order.items} items · {money(order.total)}</small></span>
                      <StatusPill status={order.status} />
                    </button>
                  ))}
                </section>
              )}
              {serviceResults.length > 0 && (
                <section>
                  <span className="search-section-label">Service</span>
                  {serviceResults.map((ticket) => (
                    <button className="search-result" key={ticket.id} onClick={() => onNavigate("service")}>
                      <span className="search-result-icon teal"><Wrench size={18} /></span>
                      <span><strong>{ticket.issue}</strong><small>{ticket.id} · {ticket.device}</small></span>
                      <StatusPill status={ticket.status} />
                    </button>
                  ))}
                </section>
              )}
              {dealerResults.length > 0 && (
                <section>
                  <span className="search-section-label">Dealers</span>
                  {dealerResults.map((dealer) => (
                    <button className="search-result" key={dealer.id} onClick={() => onNavigate("dealers")}>
                      <span className="search-result-icon violet"><Users size={18} /></span>
                      <span><strong>{dealer.name}</strong><small>{dealer.id} · {dealer.city}</small></span>
                      <StatusPill status={dealer.status} />
                    </button>
                  ))}
                </section>
              )}
              {!hasResults && (
                <div className="search-empty">
                  <span><Search size={23} /></span>
                  <strong>No matches for “{query}”</strong>
                  <p>Try a product name, order ID, customer, city or service issue.</p>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="search-help"><span><kbd>Ctrl</kbd> <kbd>K</kbd> open search</span><span>Start typing to filter instantly</span></div>
      </div>
    </div>
  );
}

function CommerceView({ role, screen, orders, tickets, onOpenProduct, onAdd, openService, person, shop }: {
  person: string;
  shop: () => void;
  role: "customer" | "dealer";
  screen: Screen;
  orders: Order[];
  tickets: ServiceTicket[];
  onOpenProduct: (product: Product) => void;
  onAdd: (product: Product) => void;
  openService: () => void;
}) {
  const [category, setCategory] = useState<Category | "All">("All");
  const [query, setQuery] = useState("");
  const [details, setDetails] = useState<Order | null>(null);
  const [sort, setSort] = useState("featured");

  const filtered = useMemo(() => {
    let result = products.filter((product) => (category === "All" || product.category === category) && product.name.toLowerCase().includes(query.toLowerCase()));
    if (sort === "low") result = [...result].sort((a, b) => (role === "dealer" ? a.dealerPrice - b.dealerPrice : a.price - b.price));
    if (sort === "rating") result = [...result].sort((a, b) => b.rating - a.rating);
    return result;
  }, [category, query, sort, role]);

  if (screen === "shop") {
    return (
      <section className="catalog-view">
        <PageHeading eyebrow={role === "dealer" ? "Partner pricing" : "Water care store"} title={role === "dealer" ? "Wholesale catalog" : "Find your perfect water solution"} subtitle={role === "dealer" ? "Approved wholesale prices are shown. Add products in packs of five." : `${products.length} certified products with free delivery and expert support.`} />
        <div className="catalog-toolbar">
          <div className="catalog-search"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search 52 products" /></div>
          <div className="filter-select"><Filter size={17} /><select value={sort} onChange={(event) => setSort(event.target.value)}><option value="featured">Featured</option><option value="low">Price: low to high</option><option value="rating">Top rated</option></select><ChevronDown size={15} /></div>
        </div>
        <div className="category-pills">
          {["All", ...categories].map((item) => <button key={item} className={cx(category === item && "active")} onClick={() => setCategory(item as Category | "All")}>{item}</button>)}
        </div>
        <div className="result-line"><span>Showing <strong>{filtered.length}</strong> products</span>{role === "dealer" && <span className="dealer-saving"><BadgeCheck size={16} /> Up to 28% partner savings</span>}</div>
        <div className="product-grid">{filtered.map((product) => <ProductCard key={product.id} product={product} role={role} onAdd={() => onAdd(product)} onOpen={() => onOpenProduct(product)} />)}</div>
      </section>
    );
  }

  if (screen === "orders") {
    const relevant = orders.filter((order) => role === "dealer" ? order.kind === "Dealer" : order.kind === "Retail");
    return (
      <section>
        <PageHeading eyebrow="Order history" title={role === "dealer" ? "Bulk orders" : "Your orders"} subtitle="Track every order from confirmation to doorstep delivery." />
        <div className="order-list">
          {relevant.map((order) => (
            <article className="order-card" key={order.id}>
              <div className="order-icon"><Box /></div>
              <div className="order-main"><div><strong>{order.id}</strong><StatusPill status={order.status} /></div><p>{order.items} items · {order.address}</p><small>{order.placedAt}</small></div>
              <div className="order-price"><strong>{money(order.total)}</strong><small>{order.payment}</small></div>
              <button className="outline-button" onClick={()=>setDetails(order)}>View details</button>
            </article>
          ))}
        </div>
        {details && <div className="modal-overlay" onMouseDown={()=>setDetails(null)}><section className="service-modal" onMouseDown={e=>e.stopPropagation()}>
          <button className="modal-close" aria-label="Close details" onClick={()=>setDetails(null)}><X/></button>
          <h2>{details.id}</h2><p>{details.address}</p>
          {details.pin && <a target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${details.pin.lat}&mlon=${details.pin.lng}`}>Delivery pin</a>}
          <div className="payment-summary">{details.lines?.map(line=><div key={line.productId}><span>{products.find(p=>p.id===line.productId)?.name}</span><strong>× {line.quantity}</strong></div>)}
          <div><span>{details.payment}</span><strong>{money(details.total)}</strong></div></div>
          <StatusPill status={orders.find(row=>row.id===details.id)?.status || details.status}/>
        </section></div>}
        {relevant.length === 0 && <div className="empty-panel">No orders yet. Your first order will appear here.</div>}
      </section>
    );
  }

  if (screen === "service") {
    return (
      <section>
        <PageHeading eyebrow={role === "dealer" ? "Dedicated partner care" : "Expert care"} title={role === "dealer" ? "Partner support" : "Service & maintenance"} subtitle="Certified technicians, transparent pricing and convenient time slots." action={<button className="primary-button" onClick={openService}><CalendarClock size={18} /> Book a service</button>} />
        <div className="service-hero">
          <div><span className="soft-icon"><Wrench /></span><h2>Keep every drop performing at its best</h2><p>Book installation, maintenance or repairs in under a minute. We’ll confirm your technician and send live updates.</p><button className="primary-button" onClick={openService}>Schedule a visit</button></div>
          <div className="service-points"><div><strong>4.9/5</strong><span>Customer rating</span></div><div><strong>90 min</strong><span>Average response</span></div><div><strong>30 days</strong><span>Service warranty</span></div></div>
        </div>
        <h3 className="section-title">Your visits</h3>
        <div className="ticket-grid">{tickets.map((ticket) => <article key={ticket.id}><div><strong>{ticket.issue}</strong><StatusPill status={ticket.status} /></div><p>{ticket.device}</p><span><CalendarClock size={16} /> {ticket.slot}</span><small>{ticket.id}</small></article>)}</div>
      </section>
    );
  }

  return role === "dealer" ? (
    <DealerHome person={person} shop={shop} orders={orders} onOpenProduct={onOpenProduct} onAdd={onAdd} />
  ) : (
    <CustomerHome person={person} shop={shop} onOpenProduct={onOpenProduct} onAdd={onAdd} openService={openService} />
  );
}

function CustomerHome({ onOpenProduct, onAdd, openService, person, shop }: { person:string; shop:()=>void; onOpenProduct: (product: Product) => void; onAdd: (product: Product) => void; openService: () => void }) {
  return (
    <section>
      <div className="welcome-line"><div><span>{new Date().toLocaleDateString("en-IN",{weekday:"long",day:"numeric",month:"long"})}</span><h1>Welcome, {person}</h1></div><div className="quality-chip"><span><Droplet size={17} fill="currentColor" /></span><div><strong>Water care</strong><small>Products & service</small></div></div></div>
      <div className="customer-hero">
        <div className="hero-copy"><span className="hero-kicker"><Sparkles size={15} /> Better water starts here</span><h2>Pure water.<br />Peace of mind.</h2><p>Smart purification and trusted care for every glass your family drinks.</p><div><button className="hero-primary" onClick={() => document.querySelector(".recommended-section")?.scrollIntoView({ behavior: "smooth" })}>Shop best sellers</button><button className="hero-secondary" onClick={openService}><Wrench size={17} /> Book a service</button></div><small><ShieldCheck size={15} /> 10 lakh+ glasses purified every day</small></div>
        <div className="hero-visual"><div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" /><div className="purifier-illustration"><div className="purifier-screen"><span>PURE</span><strong>8.4</strong></div><div className="purifier-tap" /><div className="purifier-glass"><span /></div></div><div className="floating-card clean"><Check size={15} /><span><strong>99.9% pure</strong><small>Multi-stage filtration</small></span></div><div className="floating-card mineral"><Droplet size={15} /><span><strong>Mineral+</strong><small>Balanced hydration</small></span></div></div>
      </div>
      <div className="benefit-strip"><div><span><Truck /></span><strong>Free delivery<small>Across Chennai</small></strong></div><div><span><Wrench /></span><strong>Free installation<small>By certified experts</small></strong></div><div><span><ShieldCheck /></span><strong>Genuine care<small>30-day assurance</small></strong></div><div><span><MessageCircleMore /></span><strong>Always here<small>7-day support</small></strong></div></div>
      <div className="section-head recommended-section"><div><span>Handpicked for you</span><h2>Popular right now</h2></div><button onClick={shop}>View all <ChevronRight size={17} /></button></div>
      <div className="product-grid home-products">{products.slice(0, 4).map((product) => <ProductCard key={product.id} product={product} role="customer" onAdd={() => onAdd(product)} onOpen={() => onOpenProduct(product)} />)}</div>
      <div className="care-banner"><div><span><Wrench /></span><div><small>AquaCare service</small><h3>Your purifier deserves expert hands</h3><p>Book a certified technician in under 60 seconds.</p></div></div><button className="outline-button light" onClick={openService}>Book service</button></div>
    </section>
  );
}

function DealerHome({ onOpenProduct, onAdd, orders, person, shop }: { orders:Order[]; person:string; shop:()=>void; onOpenProduct: (product: Product) => void; onAdd: (product: Product) => void }) {
  const bulk = orders.filter(o=>o.kind==="Dealer");
  const metrics = [
    { label: "Order value", value: money(bulk.reduce((sum,o)=>sum+o.total,0)), change: "All bulk orders", icon: CircleDollarSign },
    { label: "Active orders", value: String(bulk.filter(o=>o.status!=="Delivered").length), change: "In progress", icon: Truck },
    { label: "Partner savings", value: "24–28%", change: "Per unit", icon: BadgeCheck },
    { label: "Units ordered", value: String(bulk.reduce((sum,o)=>sum+o.items,0)), change: "All orders", icon: Gauge },
  ];
  return (
    <section>
      <PageHeading eyebrow="Approved partner" title={"Welcome, " + person} subtitle="Here’s how your wholesale business is moving today." action={<span className="approved-chip"><BadgeCheck size={17} /> Verified dealer</span>} />
      <div className="metric-grid">{metrics.map((metric) => <article key={metric.label}><span className="metric-icon"><metric.icon /></span><div><small>{metric.label}</small><strong>{metric.value}</strong><em>{metric.change}</em></div></article>)}</div>
      <div className="dealer-banner"><div><span>DEALER EXCLUSIVE</span><h2>Stock up. Save more.</h2><p>Order in packs of five with wholesale pricing on every unit.</p><button className="white-button" onClick={shop}>Build bulk order</button></div><div className="stacked-boxes"><Box /><Box /><Box /></div></div>
      <div className="section-head"><div><span>Wholesale picks</span><h2>Fast-moving inventory</h2></div><button onClick={shop}>Full catalog <ChevronRight size={17} /></button></div>
      <div className="product-grid home-products">{products.slice(0, 4).map((product) => <ProductCard key={product.id} product={product} role="dealer" onAdd={() => onAdd(product)} onOpen={() => onOpenProduct(product)} />)}</div>
    </section>
  );
}

function AdminView({ screen, orders, dealers, tickets, onAdvanceOrder, decide, moveVisit, resetDemo }: {
  screen: Screen;
  orders: Order[];
  dealers: Dealer[];
  tickets: ServiceTicket[];
  onAdvanceOrder: (id: string) => void;
  decide: (id: string, status: "Approved" | "Rejected") => void;
  moveVisit: (ticket: ServiceTicket) => void;
  resetDemo?: () => void;
}) {
  if (screen === "orders") return <OrdersAdmin orders={orders} onAdvanceOrder={onAdvanceOrder} />;
  if (screen === "dealers") return <DealersAdmin dealers={dealers} update={decide} />;
  if (screen === "service") return <ServiceAdmin tickets={tickets} moveVisit={moveVisit} />;
  if (screen === "automation") return <AutomationAdmin />;

  const revenue = orders.reduce((sum, order) => sum + order.total, 0);
  return (
    <section>
      <PageHeading eyebrow="Operations overview" title="Store dashboard" subtitle="Live commerce, dealer and service activity across AquaFlow." action={resetDemo && <button className="outline-button" onClick={resetDemo}><Activity size={17} /> Reset demo</button>} />
      <div className="metric-grid admin-metrics">
        <Metric label="Order value" value={money(revenue)} detail="Including pay on delivery" icon={CircleDollarSign} tone="blue" />
        <Metric label="Orders" value={String(orders.length)} detail={`${orders.filter((o) => o.status === "New").length} need attention`} icon={ShoppingBag} tone="teal" />
        <Metric label="Active dealers" value={String(dealers.filter((d) => d.status === "Approved").length)} detail={`${dealers.filter((d) => d.status === "Pending").length} pending approval`} icon={Users} tone="violet" />
        <Metric label="Open services" value={String(tickets.filter((t) => t.status !== "Completed").length)} detail="Scheduled or in progress" icon={Wrench} tone="amber" />
      </div>
      <div className="admin-grid">
        <div className="panel orders-panel">
          <div className="panel-head"><div><small>Live feed</small><h2>Recent orders</h2></div><span className="live-chip"><i /> {resetDemo ? "Demo" : "Live"}</span></div>
          <div className="compact-table">
            <div className="table-head"><span>Order</span><span>Customer</span><span>Amount</span><span>Status</span></div>
            {orders.slice(0, 5).map((order) => <div className="table-row" key={order.id}><span><strong>{order.id}</strong><small>{order.placedAt}</small></span><span><strong>{order.customer}</strong><small>{order.kind}</small></span><span><strong>{money(order.total)}</strong><small>{order.items} items</small></span><span><StatusPill status={order.status} /></span></div>)}
          </div>
        </div>
        <div className="panel activity-panel">
          <div className="panel-head"><div><small>Operations</small><h2>Recent activity</h2></div></div>
          <div className="activity-list">
            {orders.slice(0,2).map(o=><article key={o.id}><span className="activity-icon blue"><ShoppingBag/></span><div><strong>{o.kind} order · {o.status}</strong><p>{o.id} · {money(o.total)}</p><small>{o.placedAt}</small></div></article>)}
            {dealers.slice(0,1).map(d=><article key={d.id}><span className="activity-icon violet"><Users/></span><div><strong>Dealer · {d.status}</strong><p>{d.name}</p></div></article>)}
            {tickets.slice(0,1).map(t=><article key={t.id}><span className="activity-icon teal"><Wrench/></span><div><strong>{t.issue}</strong><p>{t.customer} · {t.status}</p></div></article>)}
            {!orders.length && !dealers.length && !tickets.length && <p>Orders, dealer applications and visits will appear here.</p>}
          </div>
        </div>
      </div>
      <div className="panel performance-panel">
        <div className="panel-head"><div><small>Last 7 days</small><h2>Order performance</h2></div><div className="legend"><span><i className="retail" /> Retail</span><span><i className="wholesale" /> Wholesale</span></div></div>
        <div className="chart-area"><div className="y-axis"><span>40</span><span>30</span><span>20</span><span>10</span><span>0</span></div><div className="bars">{[[16,10],[22,14],[19,18],[28,17],[34,23],[31,26],[38,29]].map((bars, index) => <div className="bar-group" key={index}><div className="bar retail" style={{ height: `${bars[0] * 2.7}px` }} /><div className="bar wholesale" style={{ height: `${bars[1] * 2.7}px` }} /><span>{["Thu","Fri","Sat","Sun","Mon","Tue","Wed"][index]}</span></div>)}</div></div>
      </div>
    </section>
  );
}

function Metric({ label, value, detail, icon: Icon, tone }: { label: string; value: string; detail: string; icon: LucideIcon; tone: string }) {
  return <article><span className={cx("metric-icon", tone)}><Icon /></span><div><small>{label}</small><strong>{value}</strong><em>{detail}</em></div></article>;
}

function OrdersAdmin({ orders, onAdvanceOrder }: { orders: Order[]; onAdvanceOrder: (id: string) => void }) {
  const [filter, setFilter] = useState("All");
  const visible = orders.filter((order) => filter === "All" || order.status === filter);
  return (
    <section>
      <PageHeading eyebrow="Order management" title="Orders" subtitle="Review payments, fulfilment and delivery progress in one place." />
      <div className="category-pills order-filters">{["All", "New", "Confirmed", "Packed", "Out for delivery", "Delivered"].map((item) => <button className={cx(filter === item && "active")} key={item} onClick={() => setFilter(item)}>{item}{item !== "All" && <span>{orders.filter((o) => o.status === item).length}</span>}</button>)}</div>
      <div className="panel full-table">
        <div className="order-admin-head"><span>Order</span><span>Customer</span><span>Type</span><span>Total</span><span>Status</span><span>Action</span></div>
        {visible.map((order) => <div className="order-admin-row" key={order.id}><span><strong>{order.id}</strong><small>{order.placedAt}</small></span><span><strong>{order.customer}</strong><small>{order.address}</small>{order.pin && <a target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${order.pin.lat}&mlon=${order.pin.lng}`}>Map pin</a>}</span><span><i className={cx("kind-chip", order.kind.toLowerCase())}>{order.kind}</i></span><span><strong>{money(order.total)}</strong><small>{order.items} items</small></span><span><StatusPill status={order.status} /></span><span><button className="small-action" onClick={() => onAdvanceOrder(order.id)} disabled={order.status === "Delivered"}>{order.status === "Delivered" ? "Complete" : "Move forward"}</button></span></div>)}
      </div>
    </section>
  );
}

function DealersAdmin({ dealers, update }: { dealers: Dealer[]; update: (id:string, status:"Approved"|"Rejected")=>void }) {
  return (
    <section>
      <PageHeading eyebrow="Partner network" title="Dealer approvals" subtitle="Verify applicants and manage your growing wholesale network." />
      <div className="dealer-stats"><div><strong>{dealers.length}</strong><span>Total partners</span></div><div><strong>{dealers.filter((d) => d.status === "Approved").length}</strong><span>Approved</span></div><div><strong>{dealers.filter((d) => d.status === "Pending").length}</strong><span>Awaiting review</span></div></div>
      <div className="dealer-list">{dealers.map((dealer) => <article key={dealer.id}><div className="dealer-avatar">{dealer.name.split(" ").map((word) => word[0]).slice(0,2).join("")}</div><div className="dealer-info"><div><strong>{dealer.name}</strong><StatusPill status={dealer.status} /></div><p><MapPin size={15} /> {dealer.city} <span>•</span> {dealer.phone}</p><small>{dealer.volume ? "Expected volume " + dealer.volume : "Dealer application"}</small></div>{dealer.status === "Pending" ? <div className="approval-actions"><button className="reject" onClick={() => update(dealer.id, "Rejected")}><X size={16} /> Reject</button><button className="approve" onClick={() => update(dealer.id, "Approved")}><Check size={16} /> Approve</button></div> : <BadgeCheck size={19} />}</article>)}</div>
    </section>
  );
}

function ServiceAdmin({ tickets, moveVisit }: {tickets: ServiceTicket[]; moveVisit:(ticket:ServiceTicket)=>void}) {
  return (
    <section>
      <PageHeading eyebrow="Field operations" title="Service desk" subtitle="Schedule technicians and keep every customer visit on track." />
      <div className="service-board">
        {["Scheduled", "In progress", "Completed"].map((status) => <div className="service-column" key={status}><div className="column-head"><span>{status}</span><em>{tickets.filter((ticket) => ticket.status === status).length}</em></div>{tickets.filter((ticket) => ticket.status === status).map((ticket) => <article key={ticket.id}><div><strong>{ticket.id}</strong>{ticket.status!=="Completed" && <button className="small-action" onClick={()=>moveVisit(ticket)}>{ticket.status==="Scheduled" ? "Start" : "Complete"}</button>}</div><h3>{ticket.issue}</h3><p>{ticket.customer}</p><span><Box size={15} /> {ticket.device}</span><small><CalendarClock size={15} /> {ticket.slot}</small></article>)}{tickets.filter((ticket) => ticket.status === status).length === 0 && <div className="empty-column">No tickets here</div>}</div>)}
      </div>
    </section>
  );
}

function AutomationAdmin() {
  const nodes = [
    { icon: CalendarClock, label: "Daily schedule", sub: "Every day · 8:00 AM", tone: "blue" },
    { icon: Store, label: "Pick product", sub: "Google Sheets", tone: "green" },
    { icon: Sparkles, label: "Generate creative", sub: "Pollinations AI image", tone: "violet" },
    { icon: Bot, label: "Write caption", sub: "Caption + hashtags", tone: "amber" },
    { icon: MessageCircleMore, label: "Publish", sub: "Buffer → Instagram", tone: "pink" },
  ];
  return (
    <section>
      <PageHeading eyebrow="Content engine" title="AI social automation" subtitle="Google Sheets supplies one product per run. The schedule is managed in n8n." action={<span className="workflow-active"><i /> 08:00 IST</span>} />
      <div className="automation-grid">
        <div className="panel workflow-panel"><div className="panel-head"><div><small>n8n workflow</small><h2>Daily product spotlight</h2></div><a className="outline-button" target="_blank" rel="noreferrer" href="http://localhost:5678"><Settings size={17} /> Open local n8n</a></div><div className="workflow-nodes">{nodes.map((node, index) => <div className="node-wrap" key={node.label}><article className="workflow-node"><span className={node.tone}><node.icon /></span><div><strong>{node.label}</strong><small>{node.sub}</small></div><CheckCircle2 size={18} className="node-check" /></article>{index < nodes.length - 1 && <div className="node-line"><ChevronRight /></div>}</div>)}</div></div>
        <div className="instagram-card"><div className="ig-head"><div className="ig-avatar"><Droplet fill="currentColor" /></div><span><strong>AquaFlow · Preview</strong><small>Sponsored by smarter hydration</small></span><MoreHorizontal /></div><div className="ig-image"><Image src={products[1].image} alt="AI generated product post preview" fill sizes="400px" /><span>PURE LIVING<br /><small>starts with every drop</small></span></div><div className="ig-actions"><Heart /><MessageCircleMore /><span>♡</span></div><p><strong>AquaFlow · Preview</strong> Meet the Nova Alkaline RO — pure, balanced water for every moment. 💧</p><small>#PureWater #HealthyHome #AquaFlow #WaterPurifier</small></div>
      </div>
      <p className="notice-empty">View execution history in n8n on the automation computer. The image above is a sample.</p>
    </section>
  );
}

function PageHeading({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><span>{eyebrow}</span><h1>{title}</h1><p>{subtitle}</p></div>{action && <div>{action}</div>}</div>;
}

function ServiceModal({ close, onSubmit }: { close: () => void; onSubmit: (ticket: ServiceTicket) => Promise<void> }) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const slots = [1,2,3,4].map((offset,i)=>{
    const day = new Date();
    day.setDate(day.getDate()+offset);
    return day.toLocaleDateString("en-IN",{month:"short",day:"numeric",weekday:"short",year:"numeric"}) + (i%2 ? " · 2–4 PM" : " · 10 AM–12 PM");
  });
  return <div className="modal-overlay" onMouseDown={()=>!busy && close()}><form className="service-modal" onMouseDown={e=>e.stopPropagation()} onSubmit={async e=>{
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    setBusy(true);
    try {await onSubmit({id: "SV-" + Date.now(),customer:"",device:String(fields.get("device")),issue:String(fields.get("issue")),slot:String(fields.get("slot")),status:"Scheduled"});}
    catch (err){setError(messageFor(err));setBusy(false);}
  }}>
    <button type="button" className="modal-close" onClick={close} disabled={busy}><X/></button><span className="soft-icon"><Wrench/></span>
    <h2>Book expert service</h2><p>Choose your product and a convenient visit.</p>
    <label>Product<select name="device">{products.map(p=><option key={p.id}>{p.name}</option>)}</select></label>
    <label>Service needed<select name="issue"><option>Annual maintenance</option><option>Filter replacement</option><option>Installation</option><option>Low water flow</option><option>Other repair</option></select></label>
    <label>Preferred slot<select name="slot">{slots.map(s=><option key={s}>{s}</option>)}</select></label>
    <div className="service-fee"><span>Visit fee</span><strong>₹299</strong><small>Adjusted in final service bill</small></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="primary-button wide" disabled={busy}>Confirm booking</button>
  </form></div>;
}
