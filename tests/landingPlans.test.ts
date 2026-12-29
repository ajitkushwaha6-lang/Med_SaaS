import { describe, expect, it } from 'vitest';
import { LANDING_SIGNUP_PATH, landingPlans } from '../src/pages/med/landingPlans';

describe('landingPlans (static /med marketing copy)', () => {
  it('ships exactly three plans with unique ids', () => {
    expect(landingPlans).toHaveLength(3);
    const ids = landingPlans.map((plan) => plan.id);
    expect(new Set(ids).size).toBe(3);
  });

  it('lists Starter ₹499/6 months and Yearly ₹899/year as the paid plans', () => {
    const starter = landingPlans.find((plan) => plan.id === 'starter-6-months');
    const yearly = landingPlans.find((plan) => plan.id === 'yearly');
    expect(starter?.priceLabel).toBe('₹499');
    expect(starter?.periodLabel).toBe('/ 6 months');
    expect(starter?.priceAmount).toBe(499);
    expect(yearly?.priceLabel).toBe('₹899');
    expect(yearly?.periodLabel).toBe('/ year');
    expect(yearly?.priceAmount).toBe(899);
  });

  it('marks exactly one plan as popular', () => {
    expect(landingPlans.filter((plan) => plan.popular)).toHaveLength(1);
    expect(landingPlans.find((plan) => plan.popular)?.id).toBe('yearly');
  });

  it('keeps the Custom plan free-form (contact, no rupee price)', () => {
    const custom = landingPlans.find((plan) => plan.id === 'custom');
    expect(custom?.priceAmount).toBe(0);
    expect(custom?.priceLabel).toBe('Contact us');
    expect(custom?.periodLabel).toBe('');
  });

  it('routes every plan CTA to signup (register first, buy after login)', () => {
    expect(LANDING_SIGNUP_PATH).toBe('/signup');
    for (const plan of landingPlans) {
      expect(plan.ctaLabel.length).toBeGreaterThan(0);
      expect(plan.features.length).toBeGreaterThan(0);
    }
  });
});
