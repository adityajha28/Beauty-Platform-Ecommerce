import { DEFAULT_HERO_IMAGE, HOME_PHOTOS, heroImagesFromSlides } from './hero';

test('the original one-photo catalog still produces a working carousel', () => {
  expect(heroImagesFromSlides([{ image: DEFAULT_HERO_IMAGE }])).toEqual(HOME_PHOTOS);
  expect(heroImagesFromSlides([])).toEqual(HOME_PHOTOS);
});

test('multiple active CMS photos keep their configured order', () => {
  expect(heroImagesFromSlides([
    { image: 'second', sortOrder: 2 }, { image: 'hidden', isActive: false }, { image: 'first', sortOrder: 1 }
  ])).toEqual(['first', 'second']);
});
