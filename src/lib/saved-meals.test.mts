import assert from 'node:assert/strict';
import test from 'node:test';
import { forPortion, perServing, portionLabel, normalizeIngredient } from './saved-meals.ts';

const chickenRice = {
  recipe_servings: 2,
  ingredients: [
    { name: 'Chicken breast', quantity: '400 g', calories: 660, protein_g: 124, carbs_g: 0, fat_g: 14.4, fiber_g: 0 },
    { name: 'Rice, cooked', quantity: '2 cups', calories: 410, protein_g: 8.4, carbs_g: 89, fat_g: 0.8, fiber_g: 1.2 },
  ],
};

test('one serving is the recipe divided by its servings', () => {
  const s = perServing(chickenRice);
  assert.equal(s.calories, 535);
  assert.equal(s.protein_g, 66.2);
});

test('two portion sizes give different totals (Mike 1.5, Melissa 0.75)', () => {
  const mike = forPortion(chickenRice, 1.5);
  const melissa = forPortion(chickenRice, 0.75);
  assert.deepEqual(mike, { calories: 803, protein_g: 99.3, carbs_g: 66.8, fat_g: 11.4, fiber_g: 0.9 });
  assert.deepEqual(melissa, { calories: 401, protein_g: 49.7, carbs_g: 33.4, fat_g: 5.7, fiber_g: 0.5 });
  assert.notEqual(mike.calories, melissa.calories);
});

test('labels and ingredient clean-up', () => {
  assert.equal(portionLabel(1), '1 serving');
  assert.equal(portionLabel(1.5), '1½ servings');
  assert.deepEqual(normalizeIngredient({ name: ' Oats ', calories: '150', protein_g: '' }), { name: 'Oats', quantity: null, calories: 150, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 });
});
