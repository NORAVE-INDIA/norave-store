/**
 * The Home Screen app card's words shown when Mission Control has published none (the same defaults Mission Control
 * shows faintly in its card; its TestDefaultsMatchTheStore compares the two): the card, the footer link, the steps for
 * each phone and computer, and the sign in line inside the app. Kept in a plain file so the server can read it too.
 */
export const APP_WORDS = {
  // The card and the footer link.
  title: "Keep NORAVÉ close",
  line_phone: "Add the store to your Home Screen and open it in one tap.",
  line_computer: "Place the house on your desktop and step in with one click.",
  show: "Show me how",
  add: "Add",
  later: "Not now",
  added: "I have added it",
  close: "Close",
  link_phone: "Add to your Home Screen",
  link_computer: "Keep NORAVÉ on your desktop",
  // The steps on an iPhone or iPad. They name the phone's own buttons.
  steps_phone: "Add NORAVÉ in a few taps",
  recall_menu: "Menu, Share, Add to Home Screen",
  recall_share: "Share, Add to Home Screen",
  menu_27: "Tap the menu button beside the address",
  menu_26: "Tap the three dots beside the address",
  menu_tip: "If you see Share in the bar, tap it",
  share: "Tap Share",
  more: "Tap View More, or scroll down",
  add_row: "Tap Add to Home Screen",
  web_app: "Keep Open as Web App on",
  confirm: "Tap Add",
  help_missing: "Not in the list? Scroll to the end and tap Edit Actions.",
  help_safari: "Cannot find it? Open this page in Safari.",
  // The steps everywhere else.
  steps_computer: "Add NORAVÉ in a few clicks",
  other_browser: "Open your browser's share menu",
  in_app: "Tap the three dots, then open this page in your browser",
  open_safari: "Copy the address of this page and open it in Safari",
  android: "Open the browser menu, then tap Add to Home screen",
  samsung: "Open the menu, tap Add page to, then Home screen",
  mac: "In Safari, open File, then Add to Dock. Needs macOS Sonoma or later.",
  computer: "Use the install button in the address bar",
  trademark: "Apple, iPhone, iPad and Safari are trademarks of Apple.",
  // Inside the app, for someone not signed in there.
  signin_line: "Sign in once to see your orders here.",
  signin_button: "Sign in",
} as const;

export type AppWords = Record<keyof typeof APP_WORDS, string>;

/** The longest of any of these words: Mission Control checks each one's own limit, this only stops a runaway one. */
export const APP_WORD_MAX = 120;
