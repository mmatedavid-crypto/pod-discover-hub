# Foreign catalogue cleanup, 2026-12-27

This is a non-destructive release: existing accepted (1,644), uncertain (12) and null (1) shows stay unchanged. Legacy non-transactional cleanup writes are denied, dry runs remain available. No existing data or decisions are modified by the migration. New metadata-only HU accepts stay uncertain until actual Hungarian corpus proof; existing accepts are durable and accepted shows are skipped by the periodic classifier and paid AI verifier. Existing foreign rejects stop at incremental scheduler, shared fetch entry, and DB episode insert/reassignment guard. DB podcast insert and identity-changing update check exact normalized feed keys, verified Apple show ID and Spotify ID; no domain/show-name block. New block identities table empty by default. Added restrictive public SELECT policies on shows/episodes/cards (authenticated admin still sees review queue), explicit live HU parent guard on answer view, service prerender episode route early parent gate. DB promotion guard protects alternate imports; insertion trigger skips are checked by fetchOne upsert return and rechecked before notification. New ingestion rejection log retains only normalized feed key and minimal decision/reason. No new paid reviewer call for old accepted shows. Explicit reviewed deletion remains separate.

## Review evidence and constraints

48 rejected shows, 1,913 episode IDs; stored original feed episode text was read, 31 prior explicit publisher source reviews, 17 current raw-text samples. RSS language label alone not proof. Prior source review protected reason was retention, not uncertainty; keep all existing manual protection except future narrow exact owner-approved manifest. 48 manifest entries below are **preflight only**. MasterPiece Podcast (1 ep) thin metadata and PRISMATIC (5 ep) music-only language hold; Crime Junkie & Décryptage have current primary_submitted job items; wait for terminal. English subfeed is independent of HU root (publisher https://skociaimagyarok.uk/podcasts-in-english/); HU sibling 8e081e81-4670-466e-8a53-6e80a6c0461b must remain. Tema:Autisme actual Norwegian, not Italian classification. PRISMATIC publisher https://shows.acast.com/clublife-by-tiesto/episodes/episode-044 identifies non-HU music product but no verified spoken language. Do not fetch media.

Detected exact dependent scope includes 2457 AI jobs (all terminal), 1209 historical summary backup rows, 1582 clean texts + derivation states, 1549 embeddings, 21 chunks, 2 transcripts, 100 pilot items (27 selected with no linked job / 73 applied on ingested terminal jobs, NO ACTION FK), 4 legacy review items including two active, 1050 person batch items (all terminal), 2831 disposition log, 1027 dispositions, 2557 mentions, 1606 person-podcast maps, 1773 YouTube links, and other data. Do not delete shared people, topic or organization rows. Public view gates already generally use language flags, but directly cached materialized projections must be checked/refreshed and URL/search result smoke-tested after purge.

### No unsafe partial deletion

1. Stop/verify no active job or lease per exact show/episode, including editorial, person, enrichment pilot, provider pending work. Re-read all identity links and source review hash. Verify feed history and provider IDs are unique to the target, no accepted other feed identity; do not block broad domain/YouTube channel. Review exact episode ID fingerprint. Uncertain/conflict abstain. No paid calls.
2. Stage full scoped dependency inventory in one transaction on real PG; lock targets and dependent rows, CAS all exact fingerprints. Capture restricted temporary scoped backup including all non-FK references, cascade and SET NULL relationships, with row counts and exact row hash receipts. Review linked/cross-show rules and shared references; preserve shared HU entities. Existing backups dated 20261007/13 need separate exact match review, not broad deletion. Provider jobs stay intact if mixed targets / active. No automatic broad delete or clone of source_evidence.
3. Rehearse deletion and rollback in a single transaction using explicit allowlisted scoped tables in dependency order, then compare every row count/hash and test exact accepted controls. No production DELETE until this stage passes; no old REST cleanup due its nontransactionality and full evidence copy. After commit and verification, remove temporary scoped backup. Minimal normalized exact feed identifier, confirmed platform IDs and deletion decision/count only should remain, not source content, titles, summary, full audit evidence or vectors.
4. Insert exact feed keys (including reviewed history aliases) in existing podcast_feed_blocklist with title NULL; confirmed unrelated-free platform keys in foreign_show_identity_blocks_v1. Reimport attempts via insert/update, staging, RSS fetch, search/direct detail and episode views must be tested. For an unforeseen new feed URL and unknown platform IDs, new show input still needs actual HU evidence; no blanket promise to detect deliberately changed identities.

### Tested
18/18 pure and fetch entry tests passed in isolated Node 24 TS runner, with Deno assertion/test shim, not deployed. 18/18 updated tests and core TypeScript noEmit (ES2022, DOM, DOM.Iterable) pass. Isolated PGlite SQL migration + RLS regression tests passed (normalization, sibling feed, exact provider IDs, unsupported promotion, accepted downgrade no-op, anon visibility, admin control and readonly write denial). Actual PostgreSQL rollback stage and ACL check still required. Test file scripts/test-durable-language-guard.mjs. No production writes or deletion.

## Exact current source decision and episode ID manifest

Hashes are PostgreSQL md5(concat_ws('|',id::text,rss_url,language_decision,is_hungarian::text,language_evidence::text,language_rejection_reason)) and md5(coalesce(string_agg(episode.id::text,',' order by episode.id),'')); snapshot current as of 2026-12-27, not approval or a delete command. Any drift abstain until human source re-review. No source descriptions or episode content retained in this manifest.

```json
[
  {
    "id": "024f858a-8706-438c-86e4-dcf2bea0f0d0",
    "feed": "https://feeds.simplecast.com/qm_9xx0g",
    "decision_hash": "456ee994d3d1ddbb6a6d20580c6bdd8f",
    "episode_ids_hash": "ea0c07c786c87245fd8ef60cdc015dd2",
    "episode_count": 63,
    "source_review": "prior_publisher_review",
    "state": "hold_active_job"
  },
  {
    "id": "0445ff66-063f-407a-9bac-1d1880b52030",
    "feed": "https://feed.podbean.com/thepresidentsinbox/feed.xml",
    "decision_hash": "14f9a16153032c2a4b90d467b3de50b0",
    "episode_ids_hash": "1e31a7b640fdde819105314bc85c3101",
    "episode_count": 64,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "09075aae-2c5a-4ca0-9d2e-3865a48b57a5",
    "feed": "https://anchor.fm/s/5b957710/podcast/rss",
    "decision_hash": "31a367e01f4df3bf16d29a4ba9102453",
    "episode_ids_hash": "767355566439ce949ddc487c2f5ea7e5",
    "episode_count": 34,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "094dde75-cdf9-402c-8011-8489d3015d4a",
    "feed": "https://feeds.megaphone.fm/GLT1918729224",
    "decision_hash": "f0be55c3277bac797d18ebf99ce15e1a",
    "episode_ids_hash": "f043ecdf5f90c8595a45752662e813b4",
    "episode_count": 5,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "09e00872-87e6-41e5-bfd4-aef7263f6369",
    "feed": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/8a94442e-5a74-4fa2-8b8d-ae27003a8d6b/982f5071-765c-403d-969d-ae27003a8d83/podcast.rss",
    "decision_hash": "a2f2e08cff96919a06be714e85983262",
    "episode_ids_hash": "f2d2f39bf4acba74b341a1e37c1a92b9",
    "episode_count": 72,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "1917d38d-f1b0-4ff3-b939-a286a04a61b7",
    "feed": "https://anchor.fm/s/10b2bf668/podcast/rss",
    "decision_hash": "2147b59517d023cdbdcea963dc4fda1b",
    "episode_ids_hash": "e7b1839150e53bae0e233810f33eef56",
    "episode_count": 17,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "1ea33f25-0b88-4239-921a-3b0bd90286a6",
    "feed": "https://video-api.shdsvc.dowjones.io/api/podcasts/the%20wall%20street%20journals%20your%20money%20matters/feed",
    "decision_hash": "e45cd38188944ecfb6de1fe061356c78",
    "episode_ids_hash": "ec9fa1720c4a49d7f2f58e3055759cdf",
    "episode_count": 62,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "235545a5-fb63-450c-92f5-9cc0bdf1216f",
    "feed": "https://espanolconjuan.blubrry.net/feed/podcast/",
    "decision_hash": "537e890470e0d97b2ffde94f04e58323",
    "episode_ids_hash": "0bccdf0e8cbac101cadbc0605853b85c",
    "episode_count": 61,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "38c5a978-1c34-4314-8f5b-0d9b5e2f75b7",
    "feed": "https://feeds.acast.com/public/shows/6b13074d4ffd8682d09392ad",
    "decision_hash": "5d6ee8c117b6824d189527ab1668c911",
    "episode_ids_hash": "aca374db81126cc4932e6a5085561078",
    "episode_count": 60,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "3b0711a3-2aff-45b9-bd12-efe67417e856",
    "feed": "https://feeds.megaphone.fm/david-senra",
    "decision_hash": "54ff38de2091dc6e64b37caa1309722a",
    "episode_ids_hash": "d41d8cd98f00b204e9800998ecf8427e",
    "episode_count": 0,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "3c172d8b-6d24-4651-abd3-fafcbda89375",
    "feed": "https://feeds.captivate.fm/just-focus-on-the-good/",
    "decision_hash": "81ba245a792392b3939799bc9718ecb1",
    "episode_ids_hash": "ab70ad19121dc5fa485b71e0c4901fcf",
    "episode_count": 6,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "464d5d5a-76e1-4724-abd2-d6df82534051",
    "feed": "https://anchor.fm/s/b13ef448/podcast/rss",
    "decision_hash": "6439ef029912e2e15d2310620f0a2c19",
    "episode_ids_hash": "8607a0488d7c0d993cfd291ad3497776",
    "episode_count": 95,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "5bc932dc-db8e-4f5a-805f-76d2da2e34b0",
    "feed": "https://anchor.fm/s/102ad96f4/podcast/rss",
    "decision_hash": "8bac2ba12e61b149dc8277985515ad88",
    "episode_ids_hash": "f068e4357c40c456a13ba17f510aad24",
    "episode_count": 5,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "5dc045c4-392a-48ba-8277-7fd5b582f67a",
    "feed": "https://access.acast.com/rss/6215faef4b795a5d1ffd3b62",
    "decision_hash": "3d11577b89218e604630a5af3da8a0f0",
    "episode_ids_hash": "a837328410557c1cd571f40430734298",
    "episode_count": 5,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "66b77b36-646e-406c-ac49-4c0dccce3db3",
    "feed": "https://feeds.megaphone.fm/howto",
    "decision_hash": "669b887e21ce13cf6888489a6337d37a",
    "episode_ids_hash": "612a1ac5bfe8118f4b544749024c021a",
    "episode_count": 60,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "67f1e436-daca-4d9a-9379-92b8fdaa79f4",
    "feed": "https://anchor.fm/s/119bc2158/podcast/rss",
    "decision_hash": "d03b7d34175e85f8837663eaeb99c8f0",
    "episode_ids_hash": "2dc0f03e8797b8875cc43cf996e22129",
    "episode_count": 29,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "6bb1b8fd-e958-4905-b992-f86435e9c22e",
    "feed": "https://rss.libsyn.com/shows/94145/destinations/477278.xml",
    "decision_hash": "4e379f4761342649b4bd938bb583e137",
    "episode_ids_hash": "f5afd5679ec6ea154246da46b0bfae43",
    "episode_count": 63,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "6d24165a-4afe-439a-befd-7332a4170796",
    "feed": "https://feeds.acast.com/public/shows/593eded1acfa040562f3480b",
    "decision_hash": "d40f59f65ab58b001865e00bb4b7f99c",
    "episode_ids_hash": "db8c5929200a4cd412ae01a7fe3a07d4",
    "episode_count": 5,
    "source_review": "prior_publisher_review",
    "state": "hold_music_language_review"
  },
  {
    "id": "72b58b8a-4f9b-44e8-92a4-f8190302fe91",
    "feed": "https://feeds.megaphone.fm/galaxybrain",
    "decision_hash": "65e0f495540872d4cd0f6e5fe4e4bae9",
    "episode_ids_hash": "83904ad09c7800b874221d1787cc21d5",
    "episode_count": 60,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "73874c73-6149-4e9c-8f9d-90b6384c5130",
    "feed": "https://feeds.megaphone.fm/therestisclassified",
    "decision_hash": "316e23a9e743da385b6b7ff5ac49d524",
    "episode_ids_hash": "be5c07a931f2f2400fa8b83e6ab5f451",
    "episode_count": 63,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "75c07470-ceaa-4142-b49f-6942244c471c",
    "feed": "https://feeds.captivate.fm/thesciencedilemma/",
    "decision_hash": "db72517f82bcb37060d4149964846950",
    "episode_ids_hash": "88e5ba9816c93eb39217ffed5859afb0",
    "episode_count": 16,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "79928853-3583-4597-91e5-ee0ca1cc79ca",
    "feed": "https://anchor.fm/s/460d3bd0/podcast/rss",
    "decision_hash": "eb1a297fe33bcfe9c1896a2ac5b27e3b",
    "episode_ids_hash": "2d9b4310d7b55df3d57c5db8bb906eaf",
    "episode_count": 4,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "894f8cd2-413b-4819-8475-4377cbbe3042",
    "feed": "https://anchor.fm/s/1158eabb4/podcast/rss",
    "decision_hash": "9fd19843f986e318d0bd6bf732c4afed",
    "episode_ids_hash": "dbf46d2ba71eff80209f622ccfa92f31",
    "episode_count": 44,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "8acee2c9-fc6a-44f6-be10-2438d8c912bc",
    "feed": "https://feeds.megaphone.fm/HSW2364749129",
    "decision_hash": "cfe46a7939e83afa10edea9b53bafa2a",
    "episode_ids_hash": "601ffaa9b48c91c23d04e6f5e1e3960b",
    "episode_count": 5,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "8ad34cbe-ecfa-48f0-8284-4b08b6cc86df",
    "feed": "https://feeds.acast.com/public/shows/67585b08102e6d4448d360b1",
    "decision_hash": "99474a5fbc86874ad56626eb4d61a350",
    "episode_ids_hash": "c718a4e6ff45ac07175876af0e5f3d0c",
    "episode_count": 71,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "8b53b74f-fb41-46d5-b5be-349fff281ec4",
    "feed": "https://wandschrankvibes.podigee.io/feed/mp3",
    "decision_hash": "135f2dea803105283e91cf28bdc2831c",
    "episode_ids_hash": "440cc5850aca3d4916ecc10593f7f955",
    "episode_count": 60,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "8ff487dd-8a0e-4547-9c9c-8b127a813b0d",
    "feed": "https://feeds.megaphone.fm/TNBUU2665217540",
    "decision_hash": "64839a1fb90fe3d14ac0476df2bd5690",
    "episode_ids_hash": "5574d573a6f6f5a03d5ac7e6c869176a",
    "episode_count": 9,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "93fa1aff-2dc2-45fb-a554-68e5c9b51dfa",
    "feed": "https://feeds.acast.com/public/shows/679acff465f74095106abfaa",
    "decision_hash": "22aed45830b0cac8a6eba1976aeee7c6",
    "episode_ids_hash": "45f2350a10fef175e85b5eadbb66a0f4",
    "episode_count": 5,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "a0b9174f-0a02-4cf1-9557-3d467bdbe52d",
    "feed": "https://skociaimagyarok.uk/feed/podcast/english/",
    "decision_hash": "bb20519988967b39cc97bd0841618669",
    "episode_ids_hash": "c6fb670584aeb89e4baa0ed18a50d994",
    "episode_count": 66,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "a9579f9a-17a3-4ac0-a81e-db854d9b6370",
    "feed": "https://feeds.acast.com/public/shows/b6085bcd-3542-4a43-b6a8-021e3fd251b8",
    "decision_hash": "d32897181a126a5902b91b60c0fcc970",
    "episode_ids_hash": "5220e793aa6318f7bc5083d6bf88d62f",
    "episode_count": 65,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "af7d3a51-4f0f-42b2-bb32-a49e01a10185",
    "feed": "https://feeds.megaphone.fm/SBP4341397353",
    "decision_hash": "f21765f0bbb47229ca8e0c89cb3be8dd",
    "episode_ids_hash": "d41d8cd98f00b204e9800998ecf8427e",
    "episode_count": 0,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "becb56d1-1666-4b32-a85d-972652d8774e",
    "feed": "https://lexfridman.com/feed/podcast/",
    "decision_hash": "4e75729ef3d2039dfede73af78b1ae07",
    "episode_ids_hash": "9dd1b09df4e484d820ac1ca85d4e2722",
    "episode_count": 5,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "c03b6388-823e-449f-81d3-3be660b96aef",
    "feed": "https://feeds.megaphone.fm/ARML1519631706",
    "decision_hash": "9cc1a05e32b900b4dd1adfad416df684",
    "episode_ids_hash": "59eb662c511de6ef3e584f275245ab13",
    "episode_count": 64,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "c1ebde94-cfce-42ef-a1c3-fbc2ae11cf09",
    "feed": "https://feeds.megaphone.fm/CNE3915766304",
    "decision_hash": "365a2b4977a00d121ed6417db8f76f0c",
    "episode_ids_hash": "d41d8cd98f00b204e9800998ecf8427e",
    "episode_count": 0,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "c2564e21-7b81-4887-9d06-5b97abda8309",
    "feed": "https://feeds.acast.com/public/shows/decryptage-lesechos",
    "decision_hash": "bcedf9036c15da96f30aab25535fcad8",
    "episode_ids_hash": "921c7b17f56ee58038091f7856abf52a",
    "episode_count": 37,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "hold_active_job"
  },
  {
    "id": "c28b8729-79c1-4f4f-9176-54dbcfa0fcb1",
    "feed": "https://feed.podbean.com/gdjb/feed.xml",
    "decision_hash": "b39360edd84c63187d8694566814099e",
    "episode_ids_hash": "b0cf619ee9f02b07b28f91e2d870b595",
    "episode_count": 56,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "c53cbc3d-16b3-4cd0-94f9-5c7a634ad7dc",
    "feed": "https://feeds.megaphone.fm/MSC5503498991",
    "decision_hash": "00224d230c239551b020978446a8cf43",
    "episode_ids_hash": "621bdb66916b1f6f68f21c60265bbddf",
    "episode_count": 5,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "c78aeb64-543d-40a0-9074-6e5ba77b4877",
    "feed": "https://pcr-rss.streamguys1.com/cslewis/the-cs-lewis-podcast.xml",
    "decision_hash": "98bdbd40d8e7b3a2833030347f216533",
    "episode_ids_hash": "9175be2d82ef4d93b0896c051b3e6a2b",
    "episode_count": 73,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "cbee2384-c68f-4cab-a37b-493ca4ff0967",
    "feed": "https://anchor.fm/s/109b5a374/podcast/rss",
    "decision_hash": "c53a53f37ceebc14e8bca789a350c861",
    "episode_ids_hash": "4c82d0c5f7d61d5fc89d5b37bbec0e2c",
    "episode_count": 5,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "cef84e63-1cb0-420e-a560-2f4ee6299173",
    "feed": "https://feed.podbean.com/marketmatters/feed.xml",
    "decision_hash": "566994922e19dafd45305d9eae7149fe",
    "episode_ids_hash": "468ea0d49589df75864e0de30a2354c1",
    "episode_count": 63,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "d40ffaca-92e1-4bed-a246-fa6ee0714031",
    "feed": "https://feed.cdnstream1.com/zjb/feed/download/c7/ea/24/c7ea24b5-3803-4b9d-9baa-2905b1d04032.xml",
    "decision_hash": "5ec0fbec88a7d2c115e957de6c70ef3e",
    "episode_ids_hash": "e4dfa1b55e9616cd703b3deeade7b85a",
    "episode_count": 84,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "d891dec0-56f0-4c1d-b767-41aaf6c993cf",
    "feed": "https://rss.libsyn.com/shows/28098/destinations/52647.xml",
    "decision_hash": "86a53ead69cb3e0f9feff6ca754e5d49",
    "episode_ids_hash": "aa43c1cb7a23fabc2a59051cff8bffa1",
    "episode_count": 63,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "e2d28d4d-f873-4749-aebe-90442b576d8a",
    "feed": "https://feed.firstory.me/rss/user/ckrbliqr792r8098498sujb41",
    "decision_hash": "788e47a987f8e280b0914dbf40dc5412",
    "episode_ids_hash": "14e5a8cd4df18c09ef3e3d583adeff58",
    "episode_count": 60,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "e2e8572d-877c-4b3a-9042-ba2fd2f795fc",
    "feed": "https://feeds.acast.com/public/shows/6074695893c968141d1f95bf",
    "decision_hash": "1e8a531212380142afa71e6ae7584ec4",
    "episode_ids_hash": "840b9e96d48299c288ecb3d4cb113954",
    "episode_count": 108,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "e48ce35a-ffd4-4d96-8b32-fdd7ca5cef29",
    "feed": "https://rss.amperwave.net/v2/feed/audacy/9cd8c26fb2efadde857e4050ece8143e",
    "decision_hash": "fc563fc95cc4895d7ee5a50d77cb5782",
    "episode_ids_hash": "d41d8cd98f00b204e9800998ecf8427e",
    "episode_count": 0,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "f67e7f48-fedd-473b-8b13-861ab9ca9530",
    "feed": "https://anchor.fm/s/1000e77ec/podcast/rss",
    "decision_hash": "8b8641e44878dd644a3e28f958209e7c",
    "episode_ids_hash": "f7797a2f12cc9b9ed61f9e54845a5628",
    "episode_count": 61,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "f71620cf-944b-4ae3-ade5-1e2376c6b71b",
    "feed": "https://feeds.castos.com/3n6p",
    "decision_hash": "c4d8f256bbd73b9a89f5ec62f071ba9f",
    "episode_ids_hash": "92c06c94397dfbe71ac4a6adfe791507",
    "episode_count": 54,
    "source_review": "prior_publisher_review",
    "state": "candidate_requires_transactional_preflight"
  },
  {
    "id": "fee937b3-553a-4e72-be71-ec77d74164a9",
    "feed": "https://anchor.fm/s/2527bbe8/podcast/rss",
    "decision_hash": "49e6c775afd36671f0592ae5e9ae9ec5",
    "episode_ids_hash": "16b8aaa91e0a6312e2ff8e02bde95bd6",
    "episode_count": 1,
    "source_review": "current_publisher_text_and_episode_sample",
    "state": "hold_thin_source"
  }
]
```
