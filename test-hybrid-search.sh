#!/bin/bash

# Hybrid Search Demo - Test Script
# Tests various refund evaluation scenarios

set -e

BASE_URL="${1:-http://localhost:3000}"
DELAY="${2:-1}"

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo -e "${BLUE}╔════════════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║   HYBRID SEARCH REFUND EVALUATION - TEST SUITE         ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════════════════════╝${NC}\n"

test_endpoint() {
  local scenario=$1
  local order_id=$2
  local reason=$3
  local condition=$4
  local days=$5
  
  echo -e "${YELLOW}📝 Test: $scenario${NC}"
  echo -e "   Order ID: $order_id"
  echo -e "   Days Since Purchase: $days"
  echo -e "   Condition: $condition"
  echo -e "   Reason: $reason\n"
  
  response=$(curl -s -X POST "$BASE_URL/evaluate" \
    -H "Content-Type: application/json" \
    -d "{
      \"orderId\": \"$order_id\",
      \"reason\": \"$reason\",
      \"condition\": \"$condition\",
      \"daysSincePurchase\": $days
    }")
  
  # Extract decision from response
  decision=$(echo "$response" | grep -o '"decision":"[^"]*' | cut -d'"' -f4)
  confidence=$(echo "$response" | grep -o '"confidence":[0-9.]*' | cut -d':' -f2)
  
  if [ ! -z "$decision" ]; then
    echo -e "${GREEN}✅ Decision: $decision (Confidence: $confidence)${NC}"
    
    # Show explanation
    explanation=$(echo "$response" | grep -o '"explanation":"[^"]*' | cut -d'"' -f4 | head -c 80)
    echo -e "   Explanation: ${explanation}..."
  else
    echo -e "${RED}❌ Error in response${NC}"
    echo "$response" | head -c 200
  fi
  
  echo -e ""
  sleep "$DELAY"
}

# Test 1: Within return window, unopened
test_endpoint \
  "Unopened item within return window" \
  "ORD-001" \
  "Not as described" \
  "unopened" \
  "25"

# Test 2: Outside return window
test_endpoint \
  "Item outside 30-day return window" \
  "ORD-002" \
  "Changed mind" \
  "unopened" \
  "40"

# Test 3: Defective item
test_endpoint \
  "Defective product (should override window)" \
  "ORD-001" \
  "Defective - won't turn on" \
  "defective" \
  "45"

# Test 4: Opened/used item
test_endpoint \
  "Used item within window" \
  "ORD-010" \
  "Color faded" \
  "used" \
  "15"

# Test 5: Damaged on arrival
test_endpoint \
  "Damaged on arrival" \
  "ORD-005" \
  "Damaged packaging" \
  "damaged" \
  "2"

echo -e "${BLUE}╔════════════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║             ADDITIONAL ENDPOINTS TO TEST               ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════════════════════╝${NC}\n"

echo -e "${YELLOW}📊 Get all refund requests:${NC}"
echo -e "   curl $BASE_URL/requests\n"

echo -e "${YELLOW}✅ Health check:${NC}"
echo -e "   curl $BASE_URL/health\n"

echo -e "${YELLOW}🧪 Debug info:${NC}"
echo -e "   curl $BASE_URL/debug\n"

# Fetch requests count
requests_count=$(curl -s "$BASE_URL/requests" | grep -o '"count":[0-9]*' | cut -d':' -f2)
echo -e "${GREEN}Total refund requests evaluated: $requests_count${NC}\n"

echo -e "${BLUE}✨ Test suite complete!${NC}\n"
