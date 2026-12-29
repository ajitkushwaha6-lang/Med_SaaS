export interface LandingPlan {
  id: string;
  name: string;
  priceLabel: string;
  priceAmount: number;
  periodLabel: string;
  popular: boolean;
  features: string[];
  ctaLabel: string;
}

export const LANDING_SIGNUP_PATH = '/signup';

/**
 * Static marketing copy for the /med landing page. Prices are placeholders —
 * keep in sync with the plans seed introduced by the Phase 9 subscription
 * migration (admin edits live prices from Phase 8/9).
 */
export const landingPlans: LandingPlan[] = [
  {
    id: 'starter-6-months',
    name: 'Starter',
    priceLabel: '₹499',
    priceAmount: 499,
    periodLabel: '/ 6 months',
    popular: false,
    features: ['Website + QR code', 'Up to 100 medicines', 'Email support'],
    ctaLabel: 'Choose Starter',
  },
  {
    id: 'yearly',
    name: 'Yearly',
    priceLabel: '₹899',
    priceAmount: 899,
    periodLabel: '/ year',
    popular: true,
    features: ['Everything in Starter', 'Up to 500 medicines', 'Priority support'],
    ctaLabel: 'Choose Yearly',
  },
  {
    id: 'custom',
    name: 'Custom',
    priceLabel: 'Contact us',
    priceAmount: 0,
    periodLabel: '',
    popular: false,
    features: ['Unlimited medicines', 'Custom duration', 'Dedicated onboarding'],
    ctaLabel: 'Talk to us',
  },
];
