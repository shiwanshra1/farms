import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { router } from 'expo-router';
import MarketScreen from '../market/index';
import SellScreen from '../market/sell';
import BuyScreen from '../market/buy';
import OrderScreen from '../market/order/[id]';
import BuyersScreen from '../market/buyers';
import { I18nProvider } from '@/i18n/context';
import { acceptOrder, createListing, loadBuyers, loadCatalogue, loadContact, loadMyListings, loadMyOrders, loadMyPlace, MarketCallError, moveOrder, placeOrder, useOrder } from '@/features/market/api';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<{ useEffect: (cb: () => void, deps: unknown[]) => void }>('react');
  return {
    router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u-f1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/farm/api', () => ({ farmerInfo: jest.fn(async () => ({ stateId: 'UP', districtId: 'up-ballia' })) }));
jest.mock('@/features/plots/api', () => ({ activeCropsByPlot: jest.fn(async () => ({ p1: [{ planId: 'cp1', cropId: 'wheat' }] })) }));
jest.mock('@/features/content/api', () => ({
  loadContent: jest.fn(async () => ({ bundle: { crops: [{ id: 'wheat', name: { en: 'Wheat', hi: 'गेहूँ' } }, { id: 'tomato', name: { en: 'Tomato', hi: 'टमाटर' } }, { id: 'onion', name: { en: 'Onion', hi: 'प्याज़' } }] } })),
}));
jest.mock('@/features/market/api', () => {
  class MarketCallError extends Error {
    code: string;
    constructor(_status: number, code: string) {
      super(code);
      this.code = code;
    }
  }
  return {
    MarketCallError,
    createListing: jest.fn(async () => ({ id: 'l1', status: 'active' })),
    setListingStatus: jest.fn(async () => ({ id: 'l1', status: 'paused' })),
    loadCatalogue: jest.fn(async () => []),
    placeOrder: jest.fn(async () => ({ id: 'o1', status: 'placed', offered: 2 })),
    acceptOrder: jest.fn(async () => ({ status: 'accepted' })),
    moveOrder: jest.fn(async () => ({ status: 'ready' })),
    loadMyListings: jest.fn(async () => []),
    loadMyOrders: jest.fn(async () => ({ bought: [], sold: [], offered: [] })),
    useOrder: jest.fn(),
    loadContact: jest.fn(async () => null),
    loadBuyers: jest.fn(async () => []),
    loadMyPlace: jest.fn(async () => ({ farmerId: 'f1', name: 'Ramesh Kumar', phone: '+919811111111', villageId: '111111', districtId: 'up-ballia', cell: '87283472bffffff' })),
  };
});

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);
const order = (p: Record<string, unknown> = {}) => ({ id: 'o1', buyerUid: 'u-buyer', buyerCell: '87283472bffffff', items: [{ listingId: 'l1', itemKey: 'wheat', qty: 10, unit: 'qtl' }], status: 'placed', round: 0, offeredTo: ['f1'], totalRs: 24000, ...p });
const item = (p: Record<string, unknown> = {}) => ({ id: 'l9', category: 'produce', itemKey: 'tomato', quantity: 50, unit: 'kg', priceRsPerUnit: 20, availableFrom: '2026-12-19', availableTo: '2027-01-02', delivery: 'pickup', organic: true, village: 'Sonpur', ring: 1, ...p });

beforeEach(() => {
  mockParams = {};
  jest.clearAllMocks();
});

describe('A31 sell, buy, orders and buyers near me', () => {
  it('seller lists from a running crop in 4 taps: Sell → crop → (qty, price typed) → List it', async () => {
    mockParams = { category: 'produce' };
    await wrap(<SellScreen />);
    await fireEvent.press(await screen.findByTestId('market-sell-crop-wheat'));
    await fireEvent.changeText(screen.getByTestId('market-sell-qty'), '20');
    await fireEvent.changeText(screen.getByTestId('market-sell-price'), '2400');
    await fireEvent.press(screen.getByTestId('market-sell-submit'));
    await waitFor(() => expect(createListing).toHaveBeenCalledWith(expect.objectContaining({ category: 'produce', itemKey: 'wheat', cropId: 'wheat', plotId: 'p1', quantity: 20, unit: 'qtl', priceRsPerUnit: 2400 })));
    expect(await screen.findByTestId('market-sell-done')).toBeTruthy();
    expect(screen.queryByText(/phone/i)).toBeNull();
  });

  it('sell byproducts: straw starts in quintals; a bad price is refused; no field → mark a field', async () => {
    mockParams = { category: 'byproduct' };
    jest.mocked(createListing).mockRejectedValueOnce(new MarketCallError(400, 'no_place'));
    await wrap(<SellScreen />);
    await fireEvent.press(screen.getByTestId('market-sell-item-straw'));
    await fireEvent.changeText(screen.getByTestId('market-sell-qty'), '5');
    await fireEvent.changeText(screen.getByTestId('market-sell-price'), '150.5');
    await fireEvent.press(screen.getByTestId('market-sell-submit'));
    expect(screen.getByTestId('market-sell-error')).toHaveTextContent('Enter the price in whole rupees.');
    await fireEvent.changeText(screen.getByTestId('market-sell-price'), '150');
    await fireEvent.press(screen.getByTestId('market-sell-submit'));
    expect(await screen.findByText('Mark a field first so buyers near you can find this.')).toBeTruthy();
    expect(createListing).toHaveBeenCalledWith(expect.objectContaining({ category: 'byproduct', itemKey: 'straw', unit: 'qtl', priceRsPerUnit: 150 }));
  });

  it('buyer sees village and distance only, orders, and the order opens', async () => {
    jest.mocked(loadCatalogue).mockResolvedValueOnce([item() as never, item({ id: 'l8', category: 'byproduct', itemKey: 'straw', unit: 'qtl', ring: 0, village: 'Rampur', organic: false }) as never]);
    await wrap(<BuyScreen />);
    expect(await screen.findByTestId('market-item-l9')).toHaveTextContent(/Tomato.*₹20 per kg.*50 kg available.*Sonpur · about 3 km.*Organic/s);
    expect(screen.getByTestId('market-buy-byproduct')).toHaveTextContent(/Straw/);
    expect(loadCatalogue).toHaveBeenCalledWith('87283472bffffff', 10);
    await fireEvent.changeText(screen.getByTestId('market-item-l9-qty'), '80');
    await fireEvent.press(screen.getByTestId('market-item-l9-order'));
    expect(screen.getByTestId('market-item-l9-error')).toHaveTextContent('That is more than the seller has.');
    await fireEvent.changeText(screen.getByTestId('market-item-l9-qty'), '10');
    await fireEvent.press(screen.getByTestId('market-item-l9-order'));
    await waitFor(() => expect(placeOrder).toHaveBeenCalledWith({ items: [{ listingId: 'l9', qty: 10 }], buyerCell: '87283472bffffff', buyerVillageId: '111111', buyerName: 'Ramesh Kumar', buyerPhone: '+919811111111' }));
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/market/order/[id]', params: { id: 'o1' } });
  });

  it('buyer narrows by a typed word or an item, and widens the distance (0.3.2)', async () => {
    const onion = item({ id: 'l7', itemKey: 'onion', quantity: 20, priceRsPerUnit: 25, ring: 2 });
    jest.mocked(loadCatalogue).mockResolvedValueOnce([item() as never, onion as never]).mockResolvedValueOnce([item() as never, onion as never, item({ id: 'l6', itemKey: 'onion', ring: 15 }) as never]);
    await wrap(<BuyScreen />);
    expect(await screen.findByTestId('market-item-l9')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('market-buy-search'), 'oni');
    expect(screen.queryByTestId('market-item-l9')).toBeNull();
    expect(screen.getByTestId('market-item-l7')).toHaveTextContent(/Onion.*₹25 per kg.*20 kg available/s);
    await fireEvent.changeText(screen.getByTestId('market-buy-search'), 'garlic');
    expect(screen.getByTestId('market-buy-nomatch')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('market-buy-search'), '');
    await fireEvent.press(screen.getByTestId('market-buy-pick-tomato'));
    expect(screen.getByTestId('market-item-l9')).toBeTruthy();
    expect(screen.queryByTestId('market-item-l7')).toBeNull();
    await fireEvent.press(screen.getByTestId('market-buy-km-50'));
    expect(loadCatalogue).toHaveBeenLastCalledWith('87283472bffffff', 50);
    await fireEvent.press(screen.getByTestId('market-buy-pick-onion'));
    expect(await screen.findByTestId('market-item-l6')).toHaveTextContent(/about 39 km/);
  });

  it('nothing within 10 km points to a wider distance', async () => {
    await wrap(<BuyScreen />);
    expect(await screen.findByTestId('market-buy-none')).toHaveTextContent(/Try a wider distance/);
  });

  it('buyer without a field is asked to mark one (no catalogue call)', async () => {
    jest.mocked(loadMyPlace).mockResolvedValueOnce({ farmerId: 'f1', name: 'R', phone: null, districtId: 'up-ballia', cell: null });
    await wrap(<BuyScreen />);
    expect(await screen.findByTestId('market-buy-noplace')).toBeTruthy();
    expect(loadCatalogue).not.toHaveBeenCalled();
  });

  it('rung seller: no phone before accept; Accept sends the pickup note', async () => {
    mockParams = { id: 'o1' };
    jest.mocked(useOrder).mockReturnValue({ order: order() as never, loading: false });
    await wrap(<OrderScreen />);
    expect(await screen.findByTestId('market-order-hidden')).toBeTruthy();
    expect(screen.getByTestId('market-order-total')).toHaveTextContent('Total ₹24,000');
    expect(loadContact).not.toHaveBeenCalled();
    expect(screen.queryByTestId('market-order-call')).toBeNull();
    await fireEvent.changeText(await screen.findByTestId('market-order-note'), 'Near the temple');
    await fireEvent.press(screen.getByTestId('market-order-accept'));
    await waitFor(() => expect(acceptOrder).toHaveBeenCalledWith('o1', 'Near the temple'));
  });

  it('someone else took it: the accept says so', async () => {
    mockParams = { id: 'o1' };
    jest.mocked(useOrder).mockReturnValue({ order: order() as never, loading: false });
    jest.mocked(acceptOrder).mockRejectedValueOnce(new MarketCallError(409, 'taken'));
    await wrap(<OrderScreen />);
    await fireEvent.press(await screen.findByTestId('market-order-accept'));
    expect(await screen.findByTestId('market-order-error')).toHaveTextContent('Someone else took this order.');
  });

  it('after accept: the seller sees the buyer to call and steps forward', async () => {
    mockParams = { id: 'o1' };
    jest.mocked(useOrder).mockReturnValue({ order: order({ status: 'accepted', sellerFarmerId: 'f1', pickupNote: 'Near the temple' }) as never, loading: false });
    jest.mocked(loadContact).mockResolvedValueOnce({ buyerName: 'Asha', buyerPhone: '+919800000002', sellerName: 'Ramesh', sellerPhone: '+919811111111' } as never);
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await wrap(<OrderScreen />);
    await fireEvent.press(await screen.findByTestId('market-order-call'));
    expect(open).toHaveBeenCalledWith('tel:+919800000002');
    expect(screen.getByText('Pickup point (landmark): Near the temple')).toBeTruthy();
    expect(screen.getByTestId('market-order-next')).toHaveTextContent(/Mark ready/);
    await fireEvent.press(screen.getByTestId('market-order-next'));
    await waitFor(() => expect(moveOrder).toHaveBeenCalledWith('o1', { status: 'ready' }));
  });

  it('buyer: cancel while waiting', async () => {
    mockParams = { id: 'o1' };
    jest.mocked(useOrder).mockReturnValue({ order: order({ buyerUid: 'u-f1', offeredTo: ['f2'] }) as never, loading: false });
    await wrap(<OrderScreen />);
    expect(screen.getByText('Telling sellers near you…')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('market-order-cancel'));
    await waitFor(() => expect(moveOrder).toHaveBeenCalledWith('o1', { status: 'cancelled' }));
  });

  it('buyer rates after hand-over', async () => {
    mockParams = { id: 'o1' };
    jest.mocked(useOrder).mockReturnValue({ order: order({ buyerUid: 'u-f1', status: 'handed_over', sellerFarmerId: 'f2' }) as never, loading: false });
    await wrap(<OrderScreen />);
    await fireEvent.press(screen.getByTestId('market-order-rate-4'));
    await fireEvent.press(screen.getByTestId('market-order-rate'));
    await waitFor(() => expect(moveOrder).toHaveBeenCalledWith('o1', { status: 'rated', rating: 4 }));
  });

  it('hub: new offers first, my listings with pause, and links to sell, buy and buyers', async () => {
    jest.mocked(loadMyOrders).mockResolvedValueOnce({ bought: [], sold: [], offered: [order() as never] });
    jest.mocked(loadMyListings).mockResolvedValueOnce([{ id: 'l1', sellerFarmerId: 'f1', category: 'produce', itemKey: 'wheat', quantity: 20, unit: 'qtl', priceRsPerUnit: 2400, status: 'active' } as never]);
    await wrap(<MarketScreen />);
    await waitFor(() => expect(loadMyOrders).toHaveBeenCalled());
    expect(await screen.findByTestId('market-offered-o1')).toHaveTextContent(/Wheat · Waiting for a seller/);
    expect(await screen.findByTestId('market-listing-l1')).toHaveTextContent(/On offer.*20 quintal available.*₹2,400 per quintal/s);
    await fireEvent.press(screen.getByTestId('market-offered-o1'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/market/order/[id]', params: { id: 'o1' } });
    await fireEvent.press(screen.getByTestId('market-buyers'));
    expect(router.push).toHaveBeenCalledWith('/market/buyers');
  });

  it('buyers near me: district directory with Call and WhatsApp; ask the team', async () => {
    jest.mocked(loadBuyers).mockResolvedValueOnce([{ id: 'b1', name: 'Ballia Traders', kind: 'trader', cropIds: ['wheat'], districtId: 'up-ballia', stateId: 'UP', phone: '+919800000009', whatsapp: true, verified: true } as never]);
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await wrap(<BuyersScreen />);
    await waitFor(() => expect(loadBuyers).toHaveBeenCalled());
    expect(await screen.findByTestId('market-buyer-b1')).toHaveTextContent(/Ballia Traders.*Trader.*Wheat.*Checked by our team/s);
    expect(loadBuyers).toHaveBeenCalledWith('up-ballia');
    await fireEvent.press(screen.getByTestId('market-buyer-b1-wa'));
    expect(open).toHaveBeenCalledWith('https://wa.me/919800000009');
    await fireEvent.press(screen.getByTestId('market-buyers-connect'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/request', params: { type: 'contact' } });
  });
});
