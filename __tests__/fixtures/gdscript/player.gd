class_name Player
extends CharacterBody2D

signal health_changed(old_value: int, new_value: int)

enum State { IDLE, RUN, ATTACK }

const MAX_HEALTH := 100

@export var health: int = MAX_HEALTH
var weapon: Weapon = null

class Inventory extends RefCounted:
	var slots: int = 8

	func add_item(item_name: String) -> bool:
		return item_name != ""

func _ready() -> void:
	var loaded: Weapon = preload("res://weapon.gd").new()
	weapon = loaded
	var fresh := Weapon.new()
	fresh.fire(1)
	take_damage(5)

static func create() -> Player:
	return Player.new()

func take_damage(amount: int) -> void:
	health -= amount
	health_changed.emit(health + amount, health)
	weapon.fire(amount)

func _process(_delta: float) -> void:
	await weapon.reload()
