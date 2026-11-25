import { Client } from '@elastic/elasticsearch';
import { env } from '../config/env.js';

const client = new Client({ node: env.ELASTICSEARCH_NODE });
const index = 'emails';

export type SearchEmailDocument = {
  id: string;
  userId: string;
  recipientEmail: string;
  subject: string;
  status: 'scheduled' | 'sent' | 'failed';
  scheduledAt: string;
  sentAt?: string;
};

export async function indexEmail(document: Record<string, unknown>) {
  await client.index({ index, id: String(document.id), document, refresh: 'wait_for' });
}
export async function searchEmails(userId: string, query: string) {
  const result = await client.search({
    index,
    query: {
      bool: {
        filter: [{ term: { 'userId.keyword': userId } }],
        must: [
          {
            multi_match: {
              query,
              fields: ['recipientEmail^2', 'recipientEmail.keyword^3', 'subject^2', 'status'],
            },
          },
        ],
      },
    },
  });
  return result.hits.hits.map((hit) => hit._source);
}

export async function removeEmailFromIndex(emailId: string) {
  try {
    await client.delete({ index, id: emailId, refresh: 'wait_for' });
  } catch (error: any) {
    if (error?.meta?.statusCode !== 404) throw error;
  }
}
