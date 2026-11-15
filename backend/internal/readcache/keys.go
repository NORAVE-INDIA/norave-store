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
