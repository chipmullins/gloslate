# Infrastructure

Everything is in AWS, region us-east-2 (Ohio). The AWS names still say `tabitat` from before the rename.

- `lightsail/setup.sh` sets up the server that runs staging and production (Docker, the self-updater, nightly backups).
- `lightsail/cloudshell.sh` is for AWS CloudShell: it makes the server's access key, gets a link to the newest backup, and moves DNS to another server.
- `aws/tabitat.yml` is the CloudFormation template for everything else: S3 buckets, SES, Route 53, the budget and the site-down alert.

How to deploy and run it is in [`../docs/deploy.md`](../docs/deploy.md).
