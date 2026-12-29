"use client";

import {
  ArrowLeft, ArrowRight, ArrowUpDown, Ban, Bell, Check, ChevronDown, ChevronUp, CircleX, Clock, CreditCard, Download, Eye, Globe, Heart, House, KeyRound,
  Lock, LogIn, LogOut, Mail, MapPin, MessageCircle, Package, PenLine, Pencil, Phone, Plus, Printer, RefreshCw, Repeat,
  RotateCcw, Ruler, Search, Send, ShoppingBag, Smartphone, Ticket, Trash2, Truck, UserRound, X, type LucideIcon,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";

/**
 * Words a store button starts with, and the icon they get. The longest phrase wins ("sign out everywhere" before
 * "sign out"). Add a line when a new button says something not listed; the same action keeps the same icon everywhere.
 * Words not listed (a label written in Mission Control) get the arrow, so no button is ever without one.
 */
const ICONS: Record<string, LucideIcon> = {
  // Bag and paying
  "add to bag": ShoppingBag, adding: ShoppingBag, "buy again": Repeat, "view bag": ShoppingBag, "back to your bag": ArrowLeft,
  checkout: Lock, "buy now": CreditCard, pay: CreditCard, paying: CreditCard, "opening payment": CreditCard, "fail the payment": CircleX,
  "have a code": Ticket, apply: Check, applying: Check, use: Ticket,
  // Going on and going back
  continue: ArrowRight, checking: ArrowRight, "skip for now": ArrowRight, skip: ArrowRight, back: ArrowLeft, "back to": ArrowLeft, done: Check, "home page": House,
  "your account": UserRound, "your saved pieces": Heart, publish: Globe,
  // Signing in and out
  "sign in": LogIn, "signing in": LogIn, "sign out": LogOut, "signing out": LogOut, "yes, sign out everywhere": LogOut,
  "keep me signed in": Check, leave: LogOut, leaving: LogOut, "not you": UserRound,
  "continue with email": Mail, "email me a code": Mail, "send me a code": Mail, "use another email": Mail,
  "use a mobile number": Smartphone, "use my password": KeyRound, "send a new code": RefreshCw,
  // Saving, changing and taking away
  save: Check, saving: Check, change: Pencil, edit: Pencil, add: Plus, cancel: X, close: X, "not now": X, clear: X,
  remove: Trash2, removing: Trash2, "yes, remove it": Trash2, "delete my account": Trash2, deleting: Trash2,
  keep: Check, "keeping it": Check, "keep shopping": ArrowRight, "yes, call it off": Ban, "calling off": Ban, "call off this request": Ban,
  "cancel this order": CircleX, "ask to cancel": CircleX, asking: CircleX,
  // Orders
  "track your order": Truck, "see your order": Package, "see it in your account": Package, "all your orders": Package,
  "review it from your order": Package, "find my order": Search, finding: Search, "search all your orders": Search,
  "download invoice": Download, "download receipt": Download, print: Printer, "return or exchange": RotateCcw,
  "get help with this order": MessageCircle, "ask for help": MessageCircle, "ask about something else": MessageCircle, "ask another question": MessageCircle,
  send: Send, sending: Send, "write a review": PenLine, "change your review": Pencil,
  // Browsing
  "show more": ChevronDown, "show 1 more": ChevronDown, "show fewer": ChevronUp, loading: ChevronDown, "show all": ChevronDown, show: Check, updating: Check, sort: ArrowUpDown,
  "check your pin code": MapPin, "tell me": Bell, "notify me": Bell, "try again": RefreshCw, "trying again": RefreshCw,
  // The Home Screen card
  "show me how": Eye, "i have added it": Check,
  // Talking to the house
  email: Mail, call: Phone, search: Search, "see all": ArrowRight, "size guide": Ruler, choose: Check, allow: Check, "only today": Clock,
};

const KEYS = Object.keys(ICONS).sort((a, b) => b.length - a.length);

/** The listed phrase a button's words start with (the longest), or "". */
export function phraseOf(label: string): string {
  const words = label.trim().toLowerCase();
  return KEYS.find((k) => words === k || [" ", "?", ","].some((end) => words.startsWith(k + end))) ?? "";
}

/** The icon for a button's words: the listed one, or the arrow. */
export function iconFor(label: string): LucideIcon {
  return ICONS[phraseOf(label)] ?? ArrowRight;
}

/** "Saving", "Signing in": the short words a button says while it works. */
export function isWorking(label: string): boolean {
  return /^\s*[a-z]+ing\b/i.test(label) && label.trim().split(/\s+/).length <= 3;
}

/**
 * The icon before a button's words. While the button works ("Save" turns "Saving") it keeps the icon it had and the
 * icon breathes, so there is a sign of progress without a spinner.
 */
export function ButtonIcon({ label, className = "size-4 shrink-0" }: { label: string; className?: string }) {
  const working = isWorking(label);
  const phrase = phraseOf(label);
  const [kept, setKept] = useState(phrase);
  if (!working && phrase !== kept) setKept(phrase);
  const reduce = useReducedMotion();
  const Icon = ICONS[working && kept ? kept : phrase] ?? ArrowRight;
  if (!working || reduce) return <Icon aria-hidden strokeWidth={1.5} className={className} />;
  return (
    <motion.span className="inline-flex" animate={{ opacity: [1, 0.35, 1] }} transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}>
      <Icon aria-hidden strokeWidth={1.5} className={className} />
    </motion.span>
  );
}
