// Local image overrides for services that don't yet have photos uploaded
// through the admin panel. Keyed by service _id. Images uploaded via the
// admin panel (primaryImage) always take precedence over these.
//
// `position` is an optional CSS object-position value controlling how the
// image is cropped inside cards (e.g. 'top' to keep the top of the photo
// visible). Defaults to center.
//
// `gallery` is an optional list of extra image URLs shown as a carousel on the
// service details page (after the primary `url`). The grid card only ever uses
// the primary `url`. A DB-uploaded gallery, if present, takes precedence.

interface ServiceGalleryImage {
  url: string;
  position?: string;
}

interface ServiceImageOverride {
  url: string;
  position?: string;
  // Gallery entries may be a bare URL, or an object with its own crop position
  // for photos (e.g. portraits) whose subject the default centre crop cuts off.
  gallery?: Array<string | ServiceGalleryImage>;
}

export const SERVICE_IMAGE_OVERRIDES: Record<string, ServiceImageOverride> = {
  // Clean-up Crew — Canberra National ACS Team
  '6a506d1821e0d200e99e3308': { url: '/images/services/canberra-cleanup-crew.jpg' },
  // Wodonga OP Shop — Wodonga Adventist Community Church
  '6a503cbb21e0d200e99e2c60': { url: '/images/services/wodonga-op-shop.jpg', position: '50% 40%' },
  // Community Yard Cleans — Wodonga Adventist Community Church Team. Formerly the
  // front-end-defined card 'local-wodonga-community-yard-cleans'; recreated as a
  // real database record on 2026-08-20, so the override is keyed by its ObjectId.
  // The cover is the crew group shot that was previously filed under Narromine's
  // Community Yard Cleans; it is the same crew, house and day as the Wodonga team
  // cover, so it was renamed to match the service that actually owns it. The gallery
  // adds the wider shot of that job, where the cut grass is visible.
  // Deliberately excluded: wodonga-op-shop.jpg (a different crew under an OP Shop
  // sign, which would misrepresent this service) and wodonga-card.jpg (same crew,
  // same ramp, same moment as the cover — a near-duplicate).
  '6a86aa0691c8b178af300b54': {
    url: '/images/services/wodonga-community-yard-cleans.jpg',
    gallery: ['/images/teams/wodonga-cover.jpg'],
  },
  // Community Yard Cleans — Narromine ACS Team.
  // Thumbnail is the crew clearing a yard; it is the hero image so it is left out
  // of the gallery below to avoid showing the same photo twice.
  '6a50af5821e0d200e99e524c': {
    url: '/images/services/narromine-yard-cleans-2.jpg',
    gallery: [
      '/images/services/narromine-yard-cleans-1.jpg',
      '/images/services/narromine-yard-cleans-3.jpg',
      '/images/services/narromine-yard-cleans-4.jpg',
    ],
  },
  // Rubbish Disposal — Narromine ACS Team (tip run / trailer loading)
  '6a50afa221e0d200e99e5444': {
    url: '/images/services/narromine-rubbish-disposal-1.jpg',
    gallery: [
      '/images/services/narromine-rubbish-disposal-2.jpg',
      '/images/services/narromine-rubbish-disposal-3.jpg',
    ],
  },
  // Lawn Care (Overgrown Residents in Housing) — Narromine ACS Team.
  // Covers the broader property-maintenance work: garden and pruning, plus the
  // house-cleaning working bee and community photos moved over from the team.
  '6a50afcf21e0d200e99e54f4': {
    url: '/images/services/narromine-lawn-care-1.jpg',
    gallery: [
      '/images/services/narromine-lawn-care-2.jpg',
      '/images/services/narromine-lawn-care-3.jpg',
      '/images/services/narromine-lawn-care-4.jpg',
      '/images/services/narromine-lawn-care-5.jpg',
      '/images/services/narromine-lawn-care-6.jpg',
      '/images/services/narromine-lawn-care-7.jpg',
      '/images/services/narromine-lawn-care-8.jpg',
      '/images/services/narromine-lawn-care-9.jpg',
      '/images/services/narromine-lawn-care-10.jpg',
    ],
  },
  // Yard Work — Bowral ACS Team
  '6a50a2d021e0d200e99e4218': {
    url: '/images/services/bowral-yard-work-1-clean.jpg',
    gallery: [
      { url: '/images/services/bowral-yard-work-2-mow.jpg', position: '50% 40%' },
      '/images/services/bowral-yard-work-3-truck.jpg',
      '/images/services/bowral-yard-work-4-team.jpg',
      '/images/services/bowral-yard-work-5-group.jpg',
    ],
  },
  // Lawn Care — Wagga Wagga ACS Team
  '6aceed40a33aa5e5946da07f': {
    url: '/images/services/wagga-wagga-lawn-care.jpg',
    position: '50% 40%',
  },
  // Wagga Wagga Crew — Wagga Wagga ACS Team (yard work crew)
  '6acf1444a33aa5e5946dacb8': {
    url: '/images/services/wagga-wagga-crew.jpg',
    position: '50% 40%',
    gallery: ['/images/services/wagga-wagga-crew-group.jpg'],
  },
  // English Classes — Canberra National Team
  '6a506fef21e0d200e99e3529': { url: '/images/services/stock-english-classes.jpg' },
  // Interior household cleaning — Canberra National Team
  '6a5070a021e0d200e99e35ca': { url: '/images/services/stock-interior-cleaning.jpg' },
  // Health Program — Canberra National Team
  '6a50726e21e0d200e99e36f0': { url: '/images/services/stock-health-program.jpg' },
  // Food Pantry — Bathurst Team
  '6a507fed21e0d200e99e3b1b': { url: '/images/services/stock-food-pantry.jpg' },
  // Odd Jobs — Bowral Team
  '6a50a5d221e0d200e99e448a': { url: '/images/services/stock-odd-jobs.jpg' },
  // Home Help — Bowral Team
  '6a50a72e21e0d200e99e4690': { url: '/images/services/stock-home-help.jpg' },
  // Community Yard Cleans — Dubbo Team
  '6a50a99021e0d200e99e4862': { url: '/images/services/stock-yard-cleans-1.jpg' },
  // Rubbish Disposal — Dubbo Team
  '6a50aaa421e0d200e99e4acb': { url: '/images/services/stock-rubbish-disposal.jpg' },
  // Lawn Care (Overgrown Residents in Housing) — Dubbo Team
  '6a50ab8921e0d200e99e4bd2': { url: '/images/services/stock-lawn-care.jpg' },
  // Yard Clean-ups — Griffith Team
  '6a50ad1021e0d200e99e4dfc': { url: '/images/services/stock-yard-cleans-2.jpg' },
  // Rubbish Removal — Griffith Team
  '6a50ad4b21e0d200e99e4f07': { url: '/images/services/stock-rubbish-removal.jpg' },
  // Pastoral Care — Griffith Team
  '6a50adc021e0d200e99e507e': { url: '/images/services/stock-pastoral-care.jpg' },
  // Kids Club — Tumbarumba Team
  '6acf0c17a33aa5e5946da7df': { url: '/images/services/stock-kids-club.jpg' },
  // Food Pantry — Queanbeyan ACS Team
  // (note: a second "Food Pantry" exists under Bathurst — different service id)
  '6a50b1b821e0d200e99e567a': {
    // Volunteers with the produce crates - used as the card thumbnail.
    url: '/images/services/queanbeyan-food-pantry-6.jpg',
    position: 'top',
    gallery: [
      { url: '/images/services/queanbeyan-food-pantry-1.jpg', position: '50% 40%' },
      { url: '/images/services/queanbeyan-food-pantry-2.jpg', position: '50% 40%' },
      { url: '/images/services/queanbeyan-food-pantry-3.jpg', position: '50% 40%' },
      { url: '/images/services/queanbeyan-food-pantry-4.jpg', position: '50% 40%' },
      { url: '/images/services/queanbeyan-food-pantry-5.jpg', position: '50% 40%' },
      { url: '/images/services/queanbeyan-food-pantry-7.jpg', position: '50% 40%' },
      { url: '/images/services/queanbeyan-food-pantry-8.jpg', position: '50% 40%' },
      { url: '/images/services/queanbeyan-food-pantry-9.jpg', position: '50% 40%' },
      { url: '/images/services/queanbeyan-food-pantry-10.jpg', position: '50% 40%' },
      { url: '/images/services/queanbeyan-food-pantry-11.jpg', position: '50% 40%' },
    ],
  },
};

export function getServiceImage(serviceId: string): string | undefined {
  return SERVICE_IMAGE_OVERRIDES[serviceId]?.url;
}

export function getServiceImagePosition(serviceId: string): string | undefined {
  return SERVICE_IMAGE_OVERRIDES[serviceId]?.position;
}

export function getServiceGallery(serviceId: string): ServiceGalleryImage[] {
  const gallery = SERVICE_IMAGE_OVERRIDES[serviceId]?.gallery ?? [];
  return gallery.map((item) => (typeof item === 'string' ? { url: item } : item));
}
