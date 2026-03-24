#!/usr/bin/env bash
# Deploy the Kalshi proxy Lambda + API Gateway via AWS SAM
# Prerequisites: AWS CLI configured, SAM CLI installed (brew install aws-sam-cli)

set -e

STACK_NAME="ampledge-kalshi-proxy"
REGION="${AWS_DEFAULT_REGION:-us-east-1}"
S3_BUCKET="${BUCKET:-ampledge-fund}"
# Set AWS_PROFILE before running if needed: AWS_PROFILE=ampledge-deploy bash deploy.sh
PROFILE_ARG=""
if [ -n "$AWS_PROFILE" ]; then
  PROFILE_ARG="--profile $AWS_PROFILE"
  echo "Using AWS profile: $AWS_PROFILE"
fi

echo "Building..."
sam build --template template.yaml

echo "Deploying to $REGION..."
sam deploy \
  --stack-name "$STACK_NAME" \
  --s3-bucket "$S3_BUCKET" \
  --s3-prefix "sam-deployments/kalshi-proxy" \
  --region "$REGION" \
  --capabilities CAPABILITY_IAM \
  --no-confirm-changeset \
  $PROFILE_ARG

echo ""
echo "Done. Copy the ApiUrl output below into your .env as REACT_APP_KALSHI_API_URL:"
aws cloudformation describe-stacks \
  --stack-name "$STACK_NAME" \
  --region "$REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" \
  --output text \
  $PROFILE_ARG
