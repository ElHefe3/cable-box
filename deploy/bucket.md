# Photo bucket (owner task)

Photos live in an S3-compatible bucket (ADR 0001, 0002). The API reads its settings from the environment, so any S3-compatible store works. This page uses Garage commands as an example; adapt them to your store. Creating the bucket and key is the owner's job because it needs access to your object store and produces a secret. Nothing here is automated, and nothing secret goes in Git.

## Create a dedicated bucket and key

Use a bucket and key made only for this project. Do not reuse another project's credentials.

```sh
garage bucket create cables-photos
garage key create cables-api
garage bucket allow --read --write cables-photos --key cables-api
garage key info cables-api --show-secret     # note the key id and secret; store them as below
```

The key needs read, write and delete on this one bucket and nothing else (no bucket creation, no other buckets).

## Where the settings go

Put these in the server's `.env` (see `.env.example`), delivered by whatever you use for secrets, never committed:

| Variable | Value |
| --- | --- |
| `STORAGE_SERVICE` | `s3` |
| `S3_ENDPOINT` | your store's S3 address, for example `https://s3.example.invalid` |
| `S3_REGION` | the store's region name (`garage` is the default the API assumes) |
| `S3_BUCKET` | `cables-photos` |
| `S3_ACCESS_KEY_ID` | the key id |
| `S3_SECRET_ACCESS_KEY` | the secret |

The API uses path-style addressing, which most self-hosted stores need.

## Check it with a canary object

Use a throwaway object, and delete only what you created:

```sh
export AWS_ACCESS_KEY_ID=...  AWS_SECRET_ACCESS_KEY=...  AWS_DEFAULT_REGION=garage
echo canary > canary.txt
aws --endpoint-url "$S3_ENDPOINT" s3 cp canary.txt s3://cables-photos/canary/canary.txt
aws --endpoint-url "$S3_ENDPOINT" s3 cp s3://cables-photos/canary/canary.txt -
aws --endpoint-url "$S3_ENDPOINT" s3 rm s3://cables-photos/canary/canary.txt
```

Then upload a photo from the app and confirm the item shows its photo.

## Revoking and backups

- Revoke: `garage key delete cables-api` (or your store's equivalent). The API then cannot read or write photos until a new key is set.
- Backups: a bucket listing is not a backup. Back up both the bucket and the database, and test a restore before storing photos you care about (ADR 0002, consequences).
- Record the owner, the endpoint and the revocation route in your own notes, not in this repository.
