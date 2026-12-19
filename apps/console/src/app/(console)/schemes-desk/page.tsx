import { RequestsView } from '@/features/requests/RequestsView';

/** C21 schemes desk: scheme help requests by status. The scheme catalogue is edited in content. */
export default function Page() {
  return <RequestsView initialGroup="schemes" titleKey="requests.schemesTitle" bodyKey="requests.schemesBody" />;
}
