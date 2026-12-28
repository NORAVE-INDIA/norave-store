/**
 * The questions on the contact page until Mission Control writes its own (Site content, Contact). Mission Control's
 * Restore default puts back the same ones (internal/site/defaults.go): change them in both places together.
 */
export const CONTACT_QUESTIONS: { question: string; answer: string }[] = [
  { question: "When will my order reach me?", answer: "Enter your pincode on a piece and it shows when it will reach you. Once your parcel leaves us, every step shows on your order." },
  {
    question: "How does a pre-order work?",
    answer: "You pay in full and your piece is made in a numbered batch. The day it leaves us is on the piece before you pay. If the batch is not made, every rupee comes back to you.",
  },
  { question: "What if the size is not right?", answer: "Your first size exchange is free. Ask within 7 days of delivery, from your order, and we collect the piece from your door." },
  { question: "Can I cancel my order?", answer: "Yes, until it leaves us, and you get the full amount back the way you paid. Open your order and choose Cancel this order." },
  { question: "Do you charge for delivery?", answer: "No. Delivery is free on every order." },
  { question: "Can I send it as a gift?", answer: "Yes. At the last step, choose This is a gift and write your note. We print it on a card and leave every price out of the parcel." },
];
