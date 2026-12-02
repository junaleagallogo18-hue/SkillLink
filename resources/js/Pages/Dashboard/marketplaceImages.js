const photographedServices = new Set([
    'plumbing', 'electrical', 'carpentry', 'masonry', 'painting', 'cleaning',
    'aircon-services', 'appliance-repair', 'computer-services', 'automotive-services',
    'cooking-food-preparation', 'baking-pastry', 'event-setup-food-service', 'bartending',
    'tailoring', 'hair-beauty', 'wellness-massage', 'driving',
]);
const groupPhotos = { 'Home & Construction': 'carpentry', 'Repair & Technology': 'appliance-repair', 'Food & Events': 'event-setup-food-service', 'Personal Services': 'tailoring' };

export const marketplacePhoto = slug => '/marketplace/' + slug + '.webp';

export const servicePhoto = category => marketplacePhoto(photographedServices.has(category.slug)
    ? category.slug
    : groupPhotos[category.service_group] ?? 'carpentry');
