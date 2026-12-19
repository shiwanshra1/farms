import { RequestsView } from '@/features/requests/RequestsView';

/** C22 insurance desk: enrol and claim help requests by status. */
export default function Page() {
  return <RequestsView initialGroup="insurance" titleKey="requests.insuranceTitle" bodyKey="requests.insuranceBody" />;
}
