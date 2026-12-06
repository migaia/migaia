/**
 * Codes, messages and fixed values of the Demo back office API. The Demo product admin matches the
 * codes, so they stay stable; the messages are English fallback text for a code it does not know.
 */

/** Path segments under which the service mounts the Demo back office API (`/demo/admin`). */
export const DEMO_ADMIN_MOUNT = ['demo', 'admin'] as const

/** `code` of an error body; each value is matched by the Demo product admin's error handling. */
export const DemoAdminCode = {
  /** The body is not valid JSON; the caller fixes the request. */
  badRequest: 'BAD_REQUEST',
  /** The path names an endpoint the method does not serve. */
  methodNotAllowed: 'METHOD_NOT_ALLOWED',
  /** No endpoint, product, category or order has that path or id. */
  notFound: 'NOT_FOUND',
  /** The order is under audit and keeps its status; the page shows the refusal. */
  orderLocked: 'ORDER_LOCKED',
  /** Another product already uses the SKU, or the saved matrix repeats one. */
  skuConflict: 'SKU_CONFLICT'
} as const

export type DemoAdminCode = (typeof DemoAdminCode)[keyof typeof DemoAdminCode]

/** Fallback messages and defaults of the Demo back office API, read by `DemoAdminApi`. */
export const DemoAdminText = {
  /** Message of `METHOD_NOT_ALLOWED`. */
  methodNotAllowed: 'Method not allowed',
  /** Message of `BAD_REQUEST`. */
  badRequest: 'Request body is not valid JSON',
  /** Message of `NOT_FOUND` for an unknown path. */
  unknownEndpoint: (path: string): string => `Unknown admin API endpoint "${path}"`,
  /** Message of `NOT_FOUND` for an unknown product id. */
  productNotFound: (id: string): string => `Product "${id}" not found`,
  /** Message of `NOT_FOUND` for an unknown category id. */
  categoryNotFound: (id: string): string => `Category "${id}" not found`,
  /** Message of `NOT_FOUND` for an unknown order id. */
  orderNotFound: (id: string): string => `Order "${id}" not found`,
  /** Message of `SKU_CONFLICT` on create. */
  skuExists: (sku: string): string => `SKU "${sku}" already exists`,
  /** Message of `SKU_CONFLICT` on save. */
  skuDuplicate: (id: string): string => `Duplicate SKU detected while updating "${id}"`,
  /** Message of `ORDER_LOCKED`. */
  orderLocked: (id: string): string =>
    `Order "${id}" is locked by fulfillment audit and cannot be advanced`,
  /** Name of a category created without one. */
  newCategory: 'New Category',
  /** Name of a product created without one. */
  newProduct: (id: string): string => `Catalog Item ${id}`,
  /** Brand of a product created without one. */
  defaultBrand: 'Aurora',
  /** Category of a product created without one. */
  defaultCategory: 'audio',
  /** Image of a product created without one. */
  defaultImage: '/assets/products/new-item.webp',
  /** Header row of the product CSV export; one name per exported column, in order. */
  csvHeader:
    'id,sku,name,brand,categoryId,price,stock,status,promotion,gift,banned,listingTime,promoTime',
  /** File name the browser saves the product CSV export under. */
  csvDisposition: 'attachment; filename="products-export.csv"',
  /** Media type of the product CSV export. */
  csvType: 'text/csv; charset=utf-8',
  /** Media type of every JSON answer. */
  jsonType: 'application/json'
} as const
