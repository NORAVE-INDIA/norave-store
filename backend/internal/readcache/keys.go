package readcache

import "strconv"

// The one table of cache keys and the tags that clear them. Mission Control's change notices carry the same tags.

// SiteKey is the published site, cleared by SiteTag.
const SiteKey = "site"

// SiteTag clears the site.
const SiteTag = "site"

// ProductListKey is one page of the product list.
func ProductListKey(limit int, cursor string) string {
	return "products:list:" + strconv.Itoa(limit) + ":" + cursor
}

// ProductListTag clears every list page.
const ProductListTag = "products"

// ProductKey is one product page, by its web address.
func ProductKey(slug string) string { return "product:" + slug }

// ProductTags clear a product page by its web address or its id.
func ProductTags(slug, id string) []string { return []string{"product:" + slug, "product:" + id} }

// LooksKey is the lookbook (every visible look), cleared by LooksTag. A product page carries LooksTag too, since its
// looks are part of it.
const LooksKey = "looks"

// LooksTag clears the lookbook and every product page that shows looks.
const LooksTag = "looks"

// CollectionsKey is the list of every live collection with its product count.
const CollectionsKey = "collections:list"

// CollectionsTag clears anything that shows a collection: Mission Control sends it for any collection change.
const CollectionsTag = "collections"

// ShopKey is the shop page: every live product, cleared by ProductListTag.
const ShopKey = "shop"

// CollectionKey is one whole collection (its row and every product in it), by its web address.
func CollectionKey(slug string) string { return "collection:" + slug }

// CollectionTags clear one collection by its web address or its id.
func CollectionTags(slug, id string) []string {
	return []string{"collection:" + slug, "collection:" + id}
}

// SearchKey is one search, by the lowercased text, the result size and whether only pieces on sale are asked for.
func SearchKey(q string, limit int, offers bool) string {
	return "search:" + strconv.Itoa(limit) + ":" + strconv.FormatBool(offers) + ":" + q
}

// FindKey is what the search that reads a long sentence matches against: every live piece with its words and
// collections, and what the store sells. Cleared by ProductListTag and CollectionsTag.
const FindKey = "search:find"
