#!/bin/bash
# Run in AWS CloudShell (us-east-2, Ohio), signed in to the account Gloslate is in.
#   bash cloudshell.sh key LIGHTSAIL_IP    make the limited access key
#   bash cloudshell.sh backup              10-minute link to the newest backup
#   bash cloudshell.sh dns OLD_IP NEW_IP   move the site's addresses (swap to undo)
set -euo pipefail
export AWS_REGION=us-east-2 AWS_PAGER=""
acct=$(aws sts get-caller-identity --query Account --output text)
isip() { [[ $1 =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || { echo "Not an IP address: '$1'"; exit 1; }; }
case "${1:-}" in
key)
  isip "${2:-}"; user=gloslate-lightsail
  aws iam get-user --user-name $user >/dev/null 2>&1 || aws iam create-user --user-name $user --tags Key=Project,Value=tabitat >/dev/null
  # Same rights the old server's role had. Email and texts only work from this server's IP.
  aws iam put-user-policy --user-name $user --policy-name gloslate-server --policy-document "$(cat <<J
{"Version":"2012-10-17","Statement":[
{"Sid":"Files","Effect":"Allow","Action":["s3:GetObject","s3:PutObject","s3:DeleteObject","s3:ListBucket"],
 "Resource":["arn:aws:s3:::tabitat-staging-files-$acct","arn:aws:s3:::tabitat-staging-files-$acct/*","arn:aws:s3:::tabitat-production-files-$acct","arn:aws:s3:::tabitat-production-files-$acct/*"]},
{"Sid":"BackupsWriteOnly","Effect":"Allow","Action":"s3:PutObject","Resource":"arn:aws:s3:::tabitat-backups-$acct/*"},
{"Sid":"Email","Effect":"Allow","Action":["ses:SendEmail","ses:SendRawEmail"],"Resource":"*",
 "Condition":{"StringLike":{"ses:FromAddress":["*@tabitat.app","*@gloslate.app"]},"IpAddress":{"aws:SourceIp":"$2/32"}}},
{"Sid":"TextMessages","Effect":"Allow","Action":"sns:Publish","NotResource":"arn:aws:sns:*:*:*","Condition":{"IpAddress":{"aws:SourceIp":"$2/32"}}}]}
J
)"
  echo "Type these into gloslate-keys on Lightsail. Don't save or share them; the secret is shown once."
  aws iam create-access-key --user-name $user --query 'AccessKey.[AccessKeyId,SecretAccessKey]' --output text | tr '\t' '\n' ;;
backup)
  b=tabitat-backups-$acct
  k=$(aws s3api list-objects-v2 --bucket "$b" --prefix tabitat-production-db/ --query 'sort_by(Contents,&LastModified)[-1].Key' --output text)
  [ -n "$k" ] && [ "$k" != None ] || { echo "No backups found."; exit 1; }
  echo "Newest: $k (times are UTC)"; echo "The link works for 10 minutes. Anyone with it can download your data:"
  aws s3 presign "s3://$b/$k" --expires-in 600 ;;
dns)
  isip "${2:-}"; isip "${3:-}"
  for d in gloslate.app tabitat.app; do
    z=$(aws route53 list-hosted-zones-by-name --dns-name $d --query "HostedZones[?Name=='$d.'].Id" --output text)
    [ -n "$z" ] && [ "$z" != None ] || { echo "No zone for $d"; exit 1; }
    aws route53 list-resource-record-sets --hosted-zone-id "$z" --output json |
      jq --arg o "$2" --arg n "$3" '{Changes:[.ResourceRecordSets[]|select(.Type=="A" and (.ResourceRecords//[]|map(.Value)==[$o]))|.ResourceRecords=[{Value:$n}]|{Action:"UPSERT",ResourceRecordSet:.}]}' > "/tmp/$d.json"
    echo "$d ($(jq '.Changes|length' "/tmp/$d.json") records):"; jq -r '.Changes[].ResourceRecordSet.Name' "/tmp/$d.json" | sed 's/^/  /'
    printf '%s' "$z" > "/tmp/$d.zone"
  done
  read -rp "Point all of these at $3? (yes/no) " a; [ "$a" = yes ] || exit 1
  for d in gloslate.app tabitat.app; do
    [ "$(jq '.Changes|length' "/tmp/$d.json")" = 0 ] && continue
    aws route53 change-resource-record-sets --hosted-zone-id "$(cat "/tmp/$d.zone")" --change-batch "file:///tmp/$d.json" --query ChangeInfo.Status --output text
  done; echo "Done. Takes about 5 minutes to spread." ;;
*) sed -n '2,5p' "$0"; exit 1 ;;
esac
