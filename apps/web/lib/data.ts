export const plans = [
  { name: 'Daily Profit Plan', amount: 'RM 100', profit: 'RM 80', roi: '80%', days: 28 },
  { name: 'Premium Growth Plan', amount: 'RM 1,000', profit: 'RM 800', roi: '80%', days: 60, popular: true },
  { name: 'Mega Share Plan', amount: 'RM 1,000', profit: 'RM 4,000', roi: '80%', days: 90 },
];

export const navLinks = [
  ['/', 'Home'],
  ['/about', 'About'],
  ['/plans', 'Investment Plans'],
  ['/shareholders', 'Shareholders'],
  ['/faq', 'FAQ'],
  ['/contact', 'Contact'],
] as const;

export const faqs: { group: string; items: [string, string][] }[] = [
  {
    group: 'Getting started',
    items: [
      ['How do I create an account?', 'Press Sign Up, enter your details and confirm your email with the code we send you. After that you complete a short identity check before you can invest.'],
      ['Who can invest?', 'Adults who pass our identity check. You may be asked for an ID document and a bank account in your own name.'],
      ['Is there a minimum amount?', 'Each plan shows its own amount. You always see the exact figure before you confirm.'],
    ],
  },
  {
    group: 'Plans and returns',
    items: [
      ['How is my return calculated?', 'Before you confirm, the plan shows your amount, your profit, the total you will receive and the exact date. The same figures are saved in your account, so they never change later.'],
      ['When do I get my money back?', 'On the maturity date shown on your investment. The date is fixed when you invest.'],
      ['Are returns guaranteed?', 'No. Returns shown are projections. Real returns depend on the real profit the business earns, and we record that profit with proof before any return is paid.'],
      ['Can the plan terms change after I invest?', 'No. The terms you accepted are saved as a copy for your investment and cannot be edited.'],
    ],
  },
  {
    group: 'Deposits and withdrawals',
    items: [
      ['How do I add money?', 'Go to Deposit in your dashboard, choose a payment method and follow the steps. Your balance updates after the payment is confirmed.'],
      ['How do I withdraw?', 'Go to Withdraw, enter the amount and your bank details. Requests are reviewed by our team before they are paid.'],
      ['Why is my withdrawal pending?', 'Every withdrawal is checked by a second person before it is released. This protects your money.'],
    ],
  },
  {
    group: 'Security and privacy',
    items: [
      ['How is my account protected?', 'Strong passwords, login codes, locked sessions after too many attempts and a full record of important actions.'],
      ['Who can see my information?', 'Only you and authorised staff who need it to do their job. Every view by staff is recorded.'],
    ],
  },
];
