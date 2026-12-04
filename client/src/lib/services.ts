// Shared labels for the add-on services offered with bookings.
// Event services (service_items): lighting, special chairs, flowers.
// Food (food_items, all pure veg): lunch and hi-tea.

export const EVENT_SERVICE_CATEGORY_LABELS: Record<string, string> = {
  lighting: 'Lighting',
  seating: 'Special Event Chairs',
  decor: 'Flowers',
  audio_visual: 'Audio',
  shamiana: 'Event Setup',
  hospitality: 'Hospitality',
};

export const EVENT_SERVICE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'lighting', label: 'Lighting' },
  { id: 'seating', label: 'Special Chairs' },
  { id: 'decor', label: 'Flowers' },
] as const;

export type FoodGroup = 'lunch' | 'hi_tea';

export function foodGroup(category: string): FoodGroup {
  return category === 'snack' || category === 'beverage' ? 'hi_tea' : 'lunch';
}

export const FOOD_GROUP_LABELS: Record<FoodGroup, string> = {
  lunch: 'Veg Lunch',
  hi_tea: 'Hi-Tea',
};
