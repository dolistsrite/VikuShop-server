// Vikunja is a to-do list application to facilitate your life.
// Copyright 2018-present Vikunja and contributors. All rights reserved.
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.

package events

// MergeableEvent is an event which can absorb a later one of the same name.
type MergeableEvent interface {
	Event
	Merge(other Event)
}

// DispatchOnCommitMerged is DispatchOnCommit, but folds the event into one of the same name
// which is already pending for key, so a transaction dispatches it only once.
func DispatchOnCommitMerged(key any, event MergeableEvent) {
	queue := pendingQueue(key)
	queue.mu.Lock()
	defer queue.mu.Unlock()
	for _, pending := range queue.events {
		if m, is := pending.(MergeableEvent); is && m.Name() == event.Name() {
			m.Merge(event)
			return
		}
	}
	queue.events = append(queue.events, event)
}
