import { RequestsView } from '@/features/requests/RequestsView';

/** C04 support inbox: Contact us and other messages. */
export default function Page() {
  return <RequestsView initialGroup="support" titleKey="requests.supportTitle" bodyKey="requests.supportBody" />;
}
