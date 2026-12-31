// The journal's merchant field is a storage key. Existing business orders use
// their verified Stellar address unchanged. Personal links belong to their
// creator in a disjoint namespace, even when the recipient is that creator.
// Only the payment body's merchant address is used to build the transaction.
export const personalOwner = (creator) => 'personal/' + creator

export function personalContext(creator, recipient) {
  return {
    kind: creator === recipient ? 'collection' : 'personal',
    creator,
  }
}
